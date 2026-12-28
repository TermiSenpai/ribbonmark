import type { Annotation, Chapter, MarkColor, WorkDetail } from "@app/api-contract";
import { allBlocks, bookmarkAnchor, createAnchor, resolveAnchor } from "@app/content";
import { type TextMark, useSelectedText } from "@app/reader";
import { Button, ButtonLink, SelectionBar, Toast } from "@app/ui";
import { Link, useNavigate } from "@tanstack/react-router";
import { type RefObject, useCallback, useEffect, useMemo, useReducer, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { usePreferences } from "../api.ts";
import { colorOptions } from "../connectors/notes.ts";
import { openLookup } from "../reading/lookup.ts";
import { keysOf, keyText } from "../reading/shortcuts.ts";
import type { ReadTarget } from "../reading/target.ts";
import type { useChapterPosition } from "../reading/use-chapter-position.ts";
import { newNote, useNotes } from "../reading/use-notes.ts";
import { NoteList, useNoteRemoval } from "./note-list.tsx";
import styles from "./notes.module.css";

const MESSAGE_MS = 4000;
const FOUND_MS = 2500;
const PASSAGE = "passage";
type Point = TextMark["start"];

type Options = {
  chapter: Chapter;
  work: WorkDetail;
  article: RefObject<HTMLElement | null>;
  position: ReturnType<typeof useChapterPosition>;
  /** Note or passage to go to when the chapter opens. */
  target: ReadTarget;
  isReady: boolean;
  /** A note is about to be written: its place is the panel. */
  onWrite: () => void;
  /** Reads aloud from a point. Without it, there is no voice. */
  onSpeak?: ((point: { blockId: string; charOffset: number }) => void) | undefined;
};

/** Highlights, notes and bookmarks of the chapter that is open. */
export function useChapterNotes(options: Options) {
  const { chapter, work, article, position, target, isReady, onWrite, onSpeak } = options;
  const { t } = useTranslation();
  const navigate = useNavigate();
  const { preferences } = usePreferences();
  const store = useNotes();
  const removal = useNoteRemoval(store);
  const { selected, clear } = useSelectedText(article);
  const [activeId, setActiveId] = useState<string | null>(null);
  const [editing, setEditing] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const lastColor = useRef<MarkColor>("yellow");
  const [, measureAgain] = useReducer((count: number) => count + 1, 0);

  const notes = useMemo(
    () =>
      store.list
        .filter((note) => note.chapterId === chapter.id)
        // The text on screen and the notes can arrive from different versions of the chapter.
        .map((note): Annotation => {
          if (note.anchor.contentRevision === chapter.revision) return note;
          const anchor = resolveAnchor(chapter.document, chapter.revision, note.anchor);
          return anchor ? { ...note, anchor, located: true } : { ...note, located: false };
        })
        .sort((a, b) => a.anchor.progress - b.anchor.progress),
    [store.list, chapter],
  );
  /** A passage that was searched, while it is pointed out. */
  const [passage, setPassage] = useState<TextMark | null>(null);
  const marks = useMemo((): TextMark[] => {
    const own = notes
      .filter((note) => note.located)
      .sort((a, b) => a.createdAt.localeCompare(b.createdAt))
      .map(({ id, kind, color, note, anchor }) => ({
        id,
        kind,
        color: color ?? undefined,
        hasNote: note !== "",
        start: anchor.start,
        end: anchor.end,
      }));
    return passage ? [...own, passage] : own;
  }, [notes, passage]);
  const active = selected ? null : (notes.find((note) => note.id === activeId) ?? null);

  useEffect(() => {
    if (!message) return;
    const timer = window.setTimeout(() => setMessage(null), MESSAGE_MS);
    return () => window.clearTimeout(timer);
  }, [message]);

  // Opening a panel or turning the device moves the text under the bar.
  const isBarOpen = selected !== null || active !== null;
  useEffect(() => {
    if (!isBarOpen || !article.current) return;
    const observer = new ResizeObserver(measureAgain);
    observer.observe(article.current);
    window.addEventListener("resize", measureAgain);
    return () => {
      observer.disconnect();
      window.removeEventListener("resize", measureAgain);
    };
  }, [isBarOpen, article]);

  const { goToPoint } = position;
  const goTo = (note: Annotation) => {
    const { blockId, offset } = note.anchor.start;
    uncoverBlock(article.current, blockId);
    goToPoint({ blockId, charOffset: offset });
    const pieces = marksOf(article.current, note.id);
    for (const piece of pieces) piece.dataset.found = "";
    window.setTimeout(() => {
      for (const piece of pieces) delete piece.dataset.found;
    }, FOUND_MS);
  };

  const goToPassage = ({ block, from = 0, to }: ReadTarget) => {
    const isThere = allBlocks(chapter.document).some(({ id }) => id === block);
    if (!block || !isThere) return;
    uncoverBlock(article.current, block);
    goToPoint({ blockId: block, charOffset: from });
    if (to === undefined) return;
    const [start, end] = [from, to].map((offset) => ({ blockId: block, offset })) as [Point, Point];
    setPassage({ id: PASSAGE, kind: "highlight", color: PASSAGE, hasNote: false, start, end });
    window.setTimeout(() => setPassage(null), FOUND_MS);
  };

  const wanted = useRef<ReadTarget | null>(target.note || target.block ? target : null);
  const latest = useRef({ goTo, goToPassage });
  latest.current = { goTo, goToPassage };
  useEffect(() => {
    if (!isReady || !wanted.current || (wanted.current.note && !store.isLoaded)) return;
    const place = wanted.current;
    const note = notes.find((candidate) => candidate.id === place.note && candidate.located);
    wanted.current = null;
    // Without it in the address, loading the page again returns to the line being read.
    void navigate({ to: "/read/$chapterId", params: { chapterId: chapter.id }, search: {}, replace: true });
    if (note) latest.current.goTo(note);
    else latest.current.goToPassage(place);
  }, [isReady, store.isLoaded, notes, navigate, chapter.id]);

  const highlight = (color: MarkColor): Annotation | null => {
    if (!selected) return null;
    const { start, end } = selected.text;
    const anchor = createAnchor(chapter.document, chapter.revision, start, end);
    if (!anchor) return null;
    lastColor.current = color;
    const isSame = (note: Annotation) =>
      note.kind === "highlight" &&
      JSON.stringify([note.anchor.start, note.anchor.end]) === JSON.stringify([anchor.start, anchor.end]);
    const existing = notes.find((note) => note.located && isSame(note));
    return store.save(
      existing ? { ...existing, color } : newNote(work, chapter, { kind: "highlight", color, anchor }),
    );
  };
  const paint = (color: MarkColor) => {
    if (active) {
      lastColor.current = color;
      store.save({ ...active, color });
      setActiveId(null);
    } else if (highlight(color)) clear();
  };
  /** Tells whether there was something to write about. */
  const write = () => {
    const note = active ?? highlight(lastColor.current);
    if (!note) return false;
    clear();
    setActiveId(null);
    setEditing(note.id);
    onWrite();
    return true;
  };
  const copy = () => {
    const quote = active?.anchor.quote ?? selected?.text.text;
    if (!quote) return;
    const chapterText = t("work.chapterShort", { number: chapter.number }).toLocaleLowerCase();
    const text = t("notes.citation", { quote: quote.trim(), work: work.title, chapter: chapterText });
    void copyText(text).then((isCopied) => setMessage(t(isCopied ? "notes.copied" : "notes.copyFailed")));
    clear();
    setActiveId(null);
  };
  const speak = () => {
    const start = active?.anchor.start ?? selected?.text.start;
    if (start) onSpeak?.({ blockId: start.blockId, charOffset: start.offset });
    clear();
    setActiveId(null);
  };
  const { looksUp, defineUrl, translateUrl } = preferences;
  /** Undefined without a site to ask. */
  const lookup = (address: string | undefined) => {
    if (!looksUp || !address) return undefined;
    return () => {
      const text = active?.anchor.quote ?? selected?.text.text;
      if (text) openLookup(address, text);
    };
  };
  const removeActive = () => {
    if (!active) return;
    removal.onRemove(active);
    setActiveId(null);
  };

  const bookmarkInView = notes.find(
    ({ kind, located, anchor }) =>
      kind === "bookmark" &&
      located &&
      position.isInView({ blockId: anchor.start.blockId, charOffset: anchor.start.offset }),
  );
  const toggleBookmark = () => {
    if (bookmarkInView) {
      removal.onRemove(bookmarkInView);
      return;
    }
    const point = position.currentPoint();
    const anchor =
      point &&
      bookmarkAnchor(chapter.document, chapter.revision, {
        blockId: point.blockId,
        offset: point.charOffset,
      });
    if (!anchor) return;
    store.save(newNote(work, chapter, { kind: "bookmark", color: null, anchor }));
    setMessage(t("notes.bookmarked"));
  };

  const pointed = selected ? [selected.range] : marksOf(article.current, active?.id);
  const box = boxOf(pointed);
  const colors = colorOptions(t).map((color, index) => ({ ...color, shortcut: `${index + 1}` }));

  return {
    marks,
    /** Tapping a highlight shows what can be done with it; its sign opens the note. */
    onMark: useCallback(
      (id: string, _: HTMLElement, part: "mark" | "note") => {
        if (window.getSelection()?.toString()) return;
        if (part === "mark") {
          setActiveId((current) => (current === id ? null : id));
          return;
        }
        setActiveId(null);
        setEditing(id);
        onWrite();
      },
      [onWrite],
    ),
    paint,
    write,
    copy,
    removeActive,
    toggleBookmark,
    bookmarkInView: bookmarkInView !== undefined,
    /** Closes what is open on the text. Tells whether there was something. */
    dismiss: () => {
      if (!selected && !active) return false;
      clear();
      setActiveId(null);
      return true;
    },
    bar: (selected || active) && box && (
      <SelectionBar
        box={box}
        label={t("notes.selection")}
        colors={colors}
        color={active?.color}
        onColor={paint}
        note={{ exists: !!active?.note, onOpen: write }}
        onCopy={copy}
        onSpeak={onSpeak && speak}
        onDefine={lookup(defineUrl)}
        onTranslate={lookup(translateUrl)}
        onRemove={active ? removeActive : undefined}
        labels={{
          addNote: t("notes.add"),
          seeNote: t("notes.see"),
          copy: t("notes.copy"),
          speak: t("voice.fromHere"),
          define: t("notes.define"),
          translate: t("notes.translate"),
          remove: t("notes.remove"),
        }}
      />
    ),
    list: (onLeave: () => void) => (
      <div className={styles.list}>
        {notes.length === 0 ? (
          <p className={styles.hint}>
            {t("notes.emptyChapter", { key: keyText(keysOf(preferences).bookmark) })}
          </p>
        ) : (
          <NoteList
            narrow
            notes={notes}
            store={store}
            onRemove={removal.onRemove}
            editing={editing}
            onEdit={setEditing}
            linkTo={(note) => (
              <Link
                to="/read/$chapterId"
                params={{ chapterId: chapter.id }}
                onClick={(event) => {
                  event.preventDefault();
                  onLeave();
                  goTo(note);
                }}
              />
            )}
          />
        )}
        <ButtonLink variant="ghost" link={<Link to="/works/$workId/notes" params={{ workId: work.id }} />}>
          {t("notes.allOfWork")}
        </ButtonLink>
      </div>
    ),
    toast:
      removal.toast ??
      (message ? (
        <Toast>{message}</Toast>
      ) : store.unsent ? (
        <Toast
          action={
            <Button variant="ghost" onClick={store.dismissUnsent}>
              {t("reader.dismiss")}
            </Button>
          }
        >
          {t("notes.notSaved")}
        </Toast>
      ) : null),
  };
}

const marksOf = (root: HTMLElement | null, id: string | undefined) =>
  root && id ? [...root.querySelectorAll<HTMLElement>(`mark[data-mark-id="${CSS.escape(id)}"]`)] : [];

function boxOf(parts: readonly (Range | HTMLElement)[]) {
  const boxes = parts.map((part) => part.getBoundingClientRect()).filter(({ height }) => height > 0);
  if (boxes.length === 0) return null;
  return {
    top: Math.min(...boxes.map(({ top }) => top)),
    bottom: Math.max(...boxes.map(({ bottom }) => bottom)),
    left: Math.min(...boxes.map(({ left }) => left)),
    right: Math.max(...boxes.map(({ right }) => right)),
  };
}

/** The clipboard of the browser asks for a secure page; the old way works in the rest. */
async function copyText(text: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    const field = document.body.appendChild(document.createElement("textarea"));
    field.value = text;
    field.select();
    const isCopied = document.execCommand("copy");
    field.remove();
    return isCopied;
  }
}

/** Opens what keeps a block out of sight, as a spoiler. */
function uncoverBlock(article: HTMLElement | null, blockId: string) {
  const block = article?.querySelector(`[data-block-id="${CSS.escape(blockId)}"]`);
  for (let cover = block?.closest("details"); cover; cover = cover.parentElement?.closest("details"))
    cover.open = true;
}
