import type { CalloutKind, ContentDocument, Media, ReadingProfile } from "@app/content";
import type { Node } from "prosemirror-model";
import { type Command, EditorState, NodeSelection, Selection, type Transaction } from "prosemirror-state";
import { isInTable } from "prosemirror-tables";
import { EditorView, type NodeViewConstructor } from "prosemirror-view";
import { depthOf } from "./commands.ts";
import { fromEditor, toEditor } from "./convert.ts";
import { writingPlugins } from "./plugins.ts";
import { schema } from "./schema.ts";
import { signs } from "./signs.ts";
import { dismissSlash, type Slash, slashIn, slashMenu } from "./slash.ts";
import { addPlace, placeOf, removePlace, uploadPlaces } from "./uploads.ts";

/** A file that is already kept somewhere, with what is known of it. */
export type UploadedFile = {
  kind: "image" | "video" | "audio" | "captions";
  src: string;
  width?: number;
  height?: number;
  animated?: boolean;
  poster?: string;
};
export type Upload = (
  file: File,
  options: { signal: AbortSignal; onProgress: (progress: number) => void },
) => Promise<UploadedFile>;

/** What is drawn by React inside the text, each one in its own element. */
export type Island = { key: string; dom: HTMLElement; content: IslandContent };
export type IslandContent =
  | { type: "media"; id: string; media: Media; selected: boolean }
  | { type: "gallery"; id: string; items: Media[]; selected: boolean }
  | { type: "unknown"; selected: boolean }
  /** `progress` goes from 0 to 1. */
  | { type: "upload"; name: string; progress: number; cancel: () => void };

/** What the cursor is on, for the panel with its details. */
export type Target =
  | { type: "media"; position: number; media: Media }
  | { type: "gallery"; position: number; items: Media[] }
  | { type: "callout"; position: number; kind: CalloutKind; title: string | null }
  | { type: "table" };

export type EditorOptions = {
  document: ContentDocument;
  createId: () => string;
  placeholders: { empty: string; line: string };
  upload: Upload;
  onChange: () => void;
  onUploadError: (file: File, error: unknown) => void;
};

/** The text of a chapter while it is being written. It knows nothing about React or the server. */
export class ChapterEditor {
  state: EditorState;
  /** The menu of the slash takes the keys while it is open. */
  onSlashKey: (event: KeyboardEvent) => boolean = () => false;
  readonly upload: Upload;
  private readonly options: EditorOptions;
  private readonly listeners = new Set<() => void>();
  private readonly drawn = new Map<string, Island>();
  private drawnList: Island[] = [];
  private view: EditorView | null = null;
  private count = 0;
  private lastAdded: number | null = null;
  /** Grows with everything the writer does, to know if they went on with something else. */
  private touches = 0;

  constructor(options: EditorOptions) {
    this.options = options;
    this.upload = options.upload;
    this.state = this.newState(options.document);
  }

  private newState(document: ContentDocument): EditorState {
    const { createId, placeholders } = this.options;
    return EditorState.create({
      doc: toEditor(document),
      plugins: [
        slashMenu((event) => this.onSlashKey(event)),
        ...writingPlugins({ createId }),
        signs(placeholders),
        uploadPlaces(
          (id) => this.drawn.get(id)!.dom,
          () => {},
        ),
      ],
    });
  }

  /** Puts the editor in the page. Returns how to take it out. */
  mount(element: HTMLElement, attributes: Record<string, string>): () => void {
    const nodeViews: Record<string, NodeViewConstructor> = Object.fromEntries(
      ["media", "gallery", "unknown"].map((name) => [name, this.islandView]),
    );
    this.view = new EditorView(element, {
      state: this.state,
      attributes,
      nodeViews,
      dispatchTransaction: (transaction) => this.apply(transaction),
      scrollMargin: { top: 150, bottom: 110, left: 0, right: 0 },
      scrollThreshold: { top: 150, bottom: 110, left: 0, right: 0 },
      handlePaste: (_view, event) => this.takeFiles(event.clipboardData),
      handleDrop: (view, event, _slice, moved) => {
        if (moved || !event.dataTransfer?.files.length) return false;
        const place = view.posAtCoords({ left: event.clientX, top: event.clientY });
        if (place)
          view.dispatch(view.state.tr.setSelection(Selection.near(view.state.doc.resolve(place.pos))));
        return this.takeFiles(event.dataTransfer);
      },
    });
    this.notify();
    return () => {
      this.view?.destroy();
      this.view = null;
      for (const [key, { content }] of this.drawn) if (content.type !== "upload") this.drawn.delete(key);
    };
  }

  private takeFiles(data: DataTransfer | null): boolean {
    const files = [...(data?.files ?? [])].filter((file) => /^(image|video|audio)\//.test(file.type));
    // Word and spreadsheets add a picture of the text to the text itself.
    if (files.length === 0 || data?.types.includes("text/html")) return false;
    void this.addFiles(files);
    return true;
  }

  private apply(transaction: Transaction, isWriter = true) {
    const { state, transactions } = this.state.applyTransaction(transaction);
    this.state = state;
    this.view?.updateState(state);
    const changed = transactions.some((item) => item.docChanged);
    if (isWriter && (changed || transaction.selectionSet)) this.touches++;
    if (changed) this.options.onChange();
    this.notify();
  }

  private notify() {
    for (const listener of this.listeners) listener();
  }

  subscribe = (listener: () => void) => {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  };
  getState = () => this.state;
  /** The same list until something in it changes. */
  islands = () => this.drawnList;

  document(): ContentDocument {
    return fromEditor(this.state.doc, this.options.createId);
  }

  /** Changes the whole text, for example to go back to an older version. It can be undone. */
  replace(document: ContentDocument) {
    const doc = toEditor(document);
    const { tr } = this.state;
    tr.replaceWith(0, this.state.doc.content.size, doc.content);
    this.apply(tr.setDocAttribute("readingProfile", doc.attrs.readingProfile));
  }

  /** How this chapter is read, or null when it is read as the rest of its work. */
  readingProfile = (): ReadingProfile | null => this.state.doc.attrs.readingProfile;
  setReadingProfile(profile: ReadingProfile | null) {
    this.apply(this.state.tr.setDocAttribute("readingProfile", profile));
  }

  run(command: Command): boolean {
    return command(this.state, (transaction) => this.apply(transaction), this.view ?? undefined);
  }

  /** Runs it and goes back to the text, for buttons outside it. */
  perform(command: Command): boolean {
    const done = this.run(command);
    this.focus();
    return done;
  }

  focus() {
    this.view?.focus();
  }

  /** The start of the text, coming from the title. */
  focusStart() {
    this.apply(this.state.tr.setSelection(Selection.atStart(this.state.doc)));
    this.focus();
  }

  /** Where the cursor is in the window. */
  cursorBox() {
    return this.view?.coordsAtPos(this.state.selection.from) ?? null;
  }

  selectBlock(id: string) {
    this.state.doc.descendants((node, position) => {
      if (node.attrs.id !== id) return true;
      const { doc, tr } = this.state;
      const selection = node.isAtom
        ? NodeSelection.create(doc, position)
        : Selection.near(doc.resolve(position + 1));
      this.apply(tr.setSelection(selection).scrollIntoView());
      return false;
    });
  }

  target(): Target | null {
    const { selection } = this.state;
    if (selection instanceof NodeSelection) {
      const { node, from: position } = selection;
      if (node.type === schema.nodes.media) return { type: "media", position, media: node.attrs.media };
      if (node.type === schema.nodes.gallery) return { type: "gallery", position, items: node.attrs.items };
    }
    if (isInTable(this.state)) return { type: "table" };
    const depth = depthOf(selection.$from, schema.nodes.callout);
    if (depth < 0) return null;
    const { kind, title } = selection.$from.node(depth).attrs;
    return { type: "callout", position: selection.$from.before(depth), kind, title };
  }

  change(position: number, attribute: string, value: unknown) {
    this.apply(this.state.tr.setNodeAttribute(position, attribute, value));
  }

  remove(position: number) {
    const node = this.state.doc.nodeAt(position);
    if (!node) return;
    const { tr } = this.state;
    tr.delete(position, position + node.nodeSize);
    this.apply(tr.setSelection(Selection.near(tr.doc.resolve(position))));
    this.focus();
  }

  slash = (): Slash | null => slashIn(this.state);
  dismissSlash() {
    this.apply(dismissSlash(this.state));
  }
  /** Takes away the slash and what was typed after it, before doing what was chosen. */
  clearSlash() {
    const { $from } = this.state.selection;
    this.apply(this.state.tr.delete($from.start(), $from.end()));
  }

  /** Keeps the place of the files until they are ready, while the text goes on. */
  async addFiles(files: readonly File[], { asGallery = false } = {}): Promise<void> {
    if (files.length === 0) return;
    const groups = asGallery ? [files] : files.map((file) => [file]);
    const touches = this.touches;
    let turn = Promise.resolve();
    // They arrive in any order, but go into the text in the one in which they were chosen.
    for (const group of groups) turn = this.addGroup(group, asGallery, turn);
    await turn;
    this.finishAdding(this.touches === touches);
  }

  private async addGroup(files: readonly File[], asGallery: boolean, turn: Promise<void>) {
    const id = `upload${++this.count}`;
    const abort = new AbortController();
    const progress = files.map(() => 0);
    const draw = () => {
      const done = progress.reduce((total, item) => total + item, 0) / files.length;
      const name = files.length === 1 ? files[0]!.name : `${files[0]!.name} +${files.length - 1}`;
      this.draw(id, { type: "upload", name, progress: done, cancel: () => abort.abort() });
    };
    draw();
    this.apply(addPlace(this.state, id), false);
    const results = await Promise.all(
      files.map(async (file, index) => {
        try {
          const uploaded = await this.options.upload(file, {
            signal: abort.signal,
            onProgress: (value) => {
              progress[index] = value;
              if (this.drawn.has(id)) draw();
            },
          });
          return toMedia(uploaded, file);
        } catch (error) {
          if (!abort.signal.aborted) this.options.onUploadError(file, error);
          return null;
        }
      }),
    );
    await turn;
    const media = abort.signal.aborted ? [] : results.filter((item) => item !== null);
    const place = placeOf(this.state, id);
    const tr = removePlace(this.state, id);
    if (place !== null && media.length > 0) {
      const { gallery, media: single } = schema.nodes;
      const isGallery = asGallery && media.length > 1;
      tr.insert(place, isGallery ? gallery.create({ items: media }) : single.create({ media: media[0] }));
      this.lastAdded = place;
    }
    this.apply(tr, false);
    this.erase(id);
  }

  /** Leaves a line to go on writing, and goes to what was added if nothing else was done meanwhile. */
  private finishAdding(isIdle: boolean) {
    const { doc, tr } = this.state;
    let end = 0;
    let last: Node | null = null;
    doc.forEach((node, position) => {
      if (node.type === schema.nodes.footnote) return;
      last = node;
      end = position + node.nodeSize;
    });
    if ((last as Node | null)?.isAtom) tr.insert(end, schema.nodes.paragraph.create());
    if (isIdle && this.lastAdded !== null && doc.nodeAt(this.lastAdded)?.isAtom) {
      tr.setSelection(NodeSelection.create(tr.doc, this.lastAdded)).scrollIntoView();
    }
    this.lastAdded = null;
    this.apply(tr, false);
  }

  private draw(key: string, content: IslandContent) {
    const dom = this.drawn.get(key)?.dom ?? document.createElement("div");
    if (content.type === "upload") dom.contentEditable = "false";
    this.drawn.set(key, { key, dom, content });
    this.drawnList = [...this.drawn.values()];
    this.notify();
  }

  private erase(key: string) {
    if (!this.drawn.delete(key)) return;
    this.drawnList = [...this.drawn.values()];
    this.notify();
  }

  private islandView: NodeViewConstructor = (first, view, getPos) => {
    const key = `block${++this.count}`;
    let node = first;
    let selected = false;
    const update = () => this.draw(key, islandOf(node, selected));
    update();
    const { dom } = this.drawn.get(key)!;
    dom.dataset.island = first.type.name;
    const select = () => {
      const position = getPos();
      if (selected || position === undefined) return;
      view.dispatch(view.state.tr.setSelection(NodeSelection.create(view.state.doc, position)));
    };
    dom.addEventListener("focusin", select);
    dom.addEventListener("pointerdown", select);
    return {
      dom,
      update: (next) => {
        if (next.type !== node.type) return false;
        const isSame = next === node;
        node = next;
        if (!isSame) update();
        return true;
      },
      selectNode: () => {
        selected = true;
        dom.dataset.selected = "";
        update();
      },
      deselectNode: () => {
        selected = false;
        delete dom.dataset.selected;
        update();
      },
      // Its own buttons are not the editor's business.
      stopEvent: (event) =>
        event.target instanceof Element && event.target.closest("button, input, a") !== null,
      ignoreMutation: () => true,
      destroy: () => this.erase(key),
    };
  };
}

function islandOf(node: Node, selected: boolean): IslandContent {
  const id = (node.attrs.id as string | null) ?? "";
  if (node.type === schema.nodes.media) return { type: "media", id, media: node.attrs.media, selected };
  if (node.type === schema.nodes.gallery) return { type: "gallery", id, items: node.attrs.items, selected };
  return { type: "unknown", selected };
}

/** A picture arrives without a description, because only a person can write a good one. */
export function toMedia({ kind, src, ...details }: UploadedFile, file: File): Media | null {
  if (kind === "captions") return null;
  const alt = kind === "audio" ? file.name.replace(/\.[^.]+$/, "") : "";
  const { width, height, animated, poster } = details;
  const size = width && height ? { width, height } : {};
  if (kind === "audio") return { kind, src, alt };
  if (kind === "video") return { kind, src, alt, ...size, ...(poster ? { poster } : {}) };
  return { kind, src, alt, ...size, ...(animated ? { animated } : {}) };
}
