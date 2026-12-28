import { ChapterEditor, type EditorOptions } from "@app/editor";
import type { DraftKeeper, Written } from "./draft-keeper.ts";

type Options = Pick<EditorOptions, "createId" | "placeholders" | "upload" | "onUploadError">;

/** A chapter being written: its title, its text, and who saves them. */
export class WritingSession {
  readonly chapterId: string;
  readonly keeper: DraftKeeper;
  readonly editor: ChapterEditor;
  /** Files on their way. */
  uploading = 0;
  isPublished: boolean;
  private title: string;
  private isShowing = false;
  private readonly listeners = new Set<() => void>();

  constructor(keeper: DraftKeeper, { published }: { published: boolean }, options: Options) {
    this.keeper = keeper;
    this.chapterId = keeper.chapterId;
    this.isPublished = published;
    this.title = keeper.initial.title ?? "";
    this.editor = new ChapterEditor({
      ...options,
      document: keeper.initial.document,
      upload: async (file, details) => {
        this.uploading += 1;
        try {
          return await options.upload(file, details);
        } finally {
          this.uploading -= 1;
        }
      },
      onChange: () => this.changed(),
    });
  }

  readonly subscribe = (listener: () => void) => {
    this.listeners.add(listener);
    return () => void this.listeners.delete(listener);
  };
  readonly getTitle = () => this.title;

  setTitle(title: string) {
    this.title = title;
    this.changed();
    this.tell();
  }

  addFiles(files: readonly File[]) {
    return this.editor.addFiles(files);
  }

  read = (): Written => ({ title: this.title.trim() || null, document: this.editor.document() });

  /** Puts a text that is already saved in the place of this one. */
  show({ title, document }: Written) {
    this.isShowing = true;
    this.title = title ?? "";
    this.editor.replace(document);
    this.isShowing = false;
    this.tell();
  }

  /** Puts an older text in the place of this one, as if it had been written again. */
  restore({ title, document }: Written) {
    this.editor.replace(document);
    this.setTitle(title ?? "");
  }

  private changed() {
    if (!this.isShowing) this.keeper.change(this.read);
  }

  private tell() {
    for (const listener of this.listeners) listener();
  }
}

/** How often a closed chapter with files on their way is looked at. */
const SETTLE_MS = 500;

/**
 * The open chapters, and the closed ones that still have something to send. Going back to one of
 * those finds it as it was left, with everything that can be undone.
 */
export class SessionRegistry {
  private readonly entries = new Map<string, { session: WritingSession; users: number }>();

  get size() {
    return this.entries.size;
  }

  get sessions(): WritingSession[] {
    return [...this.entries.values()].map(({ session }) => session);
  }

  async open(chapterId: string, create: () => Promise<WritingSession>): Promise<WritingSession> {
    let entry = this.entries.get(chapterId);
    if (!entry) {
      const session = await create();
      // Somebody may have opened it meanwhile.
      entry = this.entries.get(chapterId) ?? { session, users: 0 };
      if (entry.session !== session) session.keeper.dispose();
      this.entries.set(chapterId, entry);
    }
    entry.users += 1;
    return entry.session;
  }

  close(session: WritingSession) {
    const entry = this.entries.get(session.chapterId);
    if (entry?.session !== session) return;
    entry.users -= 1;
    if (entry.users > 0) return;
    void session.keeper.flush();
    const settle = () => {
      if (entry.users > 0) return;
      if (session.uploading > 0 || session.keeper.hasPending) {
        setTimeout(settle, SETTLE_MS);
        return;
      }
      // What could not be saved waits on the device until the chapter is opened again.
      session.keeper.hide();
      session.keeper.dispose();
      this.entries.delete(session.chapterId);
    };
    setTimeout(settle, 0);
  }

  /** The chapter was deleted, or its text is not wanted any more. */
  forget(session: WritingSession) {
    session.keeper.dispose();
    this.entries.delete(session.chapterId);
  }
}
