import type { Passage } from "@app/api-contract";
import {
  ChipGroup,
  type LinkElement,
  PageHeader,
  type ResultGroup,
  type ResultRow,
  SearchPanel,
  SwitchRow,
} from "@app/ui";
import { useQuery } from "@tanstack/react-query";
import { Link, useNavigate } from "@tanstack/react-router";
import {
  BookOpenText,
  ChartNoAxesColumn,
  House,
  LibraryBig,
  ListTree,
  ListVideo,
  Moon,
  Sparkles,
  StickyNote,
  Sun,
} from "lucide-react";
import {
  cloneElement,
  type ReactElement,
  useDeferredValue,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { useTranslation } from "react-i18next";
import { queries, usePreferences } from "../api.ts";
import { useColorMode } from "../color-mode.ts";
import { fold, hasWords, searchWorks } from "../connectors/catalogue.ts";
import { chapterName, coverOf, workLine } from "../connectors/library.ts";
import { workLink } from "../library/work-items.tsx";
import { useNotes } from "../reading/use-notes.ts";
import styles from "./screens.module.css";

const places = ["all", "works", "text", "notes", "actions"] as const;
type Place = (typeof places)[number];
/** How many of each are shown together, and when only one kind is asked for. */
const TOGETHER = { works: 4, chapters: 3, text: 6, notes: 3, actions: 4 };
const ALONE = 50;
const WAIT_MS = 180;

/** The page of the search, for phones and tablets. What was searched stays in its address. */
export function SearchScreen({ query }: { query: string }) {
  const { t } = useTranslation();
  const navigate = useNavigate();
  return (
    <div className={styles.page}>
      <PageHeader title={t("search.title")} />
      <SearchBox
        variant="page"
        initial={query}
        onSettled={(q) =>
          void navigate({ to: "/search", search: q ? { q } : {}, replace: true, resetScroll: false })
        }
      />
    </div>
  );
}

export function SearchBox({
  variant,
  initial = "",
  onSettled,
  onDone,
}: {
  variant: "page" | "dialog";
  initial?: string;
  /** The reader has stopped writing. */
  onSettled?: (query: string) => void;
  /** Something was opened. */
  onDone?: () => void;
}) {
  const { t } = useTranslation();
  const [text, setText] = useState(initial);
  const [place, setPlace] = useState<Place>("all");
  const { preferences, change } = usePreferences();
  const withinRead = preferences.searchWithinRead ?? true;
  const settled = useSettled(text.trim(), WAIT_MS);
  const input = useRef<HTMLInputElement>(null);
  const latest = useRef(onSettled);
  latest.current = onSettled;

  useEffect(() => input.current?.focus({ preventScroll: true }), []);
  const lastSettled = useRef(settled);
  useEffect(() => {
    if (lastSettled.current === settled) return;
    lastSettled.current = settled;
    latest.current?.(settled);
  }, [settled]);

  const here = useLocalResults(useDeferredValue(text.trim()), onDone);
  const wantsText = place === "all" || place === "text";
  const found = useQuery({
    ...queries.search(settled, withinRead),
    enabled: settled !== "" && wantsText,
  });
  const inText = useMemo(() => {
    if (!found.data || !settled) return { chapters: [], text: [] };
    const source = (item: Passage | { workTitle: string; chapterNumber: string }) =>
      t("notes.source", {
        work: item.workTitle,
        chapter: t("work.chapterShort", { number: item.chapterNumber }).toLocaleLowerCase(),
      });
    return {
      chapters: found.data.chapters.map(
        (chapter): ResultRow => ({
          id: chapter.chapterId,
          title: chapterName({ number: chapter.chapterNumber, title: chapter.chapterTitle }, t),
          detail: chapter.workTitle,
          icon: <BookOpenText size="1.25rem" aria-hidden />,
          link: (
            <Link
              to="/read/$chapterId"
              params={{ chapterId: chapter.chapterId }}
              onClick={() => onDone?.()}
            />
          ),
        }),
      ),
      text: found.data.passages.map(
        (passage): ResultRow => ({
          id: `${passage.chapterId}/${passage.blockId}`,
          title: (
            <>
              {passage.before}
              <mark>{passage.match}</mark>
              {passage.after}
            </>
          ),
          detail: source(passage),
          quote: true,
          icon: <ListTree size="1.25rem" aria-hidden />,
          link: (
            <Link
              to="/read/$chapterId"
              params={{ chapterId: passage.chapterId }}
              search={{
                block: passage.blockId,
                from: passage.offset,
                to: passage.offset + passage.match.length,
              }}
              onClick={() => onDone?.()}
            />
          ),
        }),
      ),
    };
  }, [found.data, settled, t, onDone]);

  const all = { ...here, ...inText };
  const groupsOf: Record<Place, (keyof typeof all)[]> = {
    all: ["works", "chapters", "text", "notes", "actions"],
    works: ["works"],
    text: ["chapters", "text"],
    notes: ["notes"],
    actions: ["actions"],
  };
  const titles: Record<keyof typeof all, string> = {
    works: t("search.works"),
    chapters: t("search.chapters"),
    text: t("search.inText"),
    notes: t("search.yourNotes"),
    actions: t("search.actions"),
  };
  // What goes under something that has not arrived waits for it, so as not to jump down later.
  const { isLoading: areWorksComing } = useQuery(queries.works);
  const isTextComing = found.isLoading && place === "all";
  const ready = areWorksComing ? [] : isTextComing ? groupsOf.works : groupsOf[place];
  const groups = ready.flatMap((id): ResultGroup[] => {
    const rows = all[id];
    const limit = place === "all" ? TOGETHER[id] : ALONE;
    if (rows.length === 0 || (text.trim() === "" && place !== "actions")) return [];
    return [
      {
        id,
        title: titles[id],
        rows: rows.slice(0, limit),
        more: rows.length > limit && place === "all" && (
          <button
            type="button"
            className={styles.seeMore}
            onClick={() => {
              setPlace(id === "chapters" ? "text" : id);
              input.current?.focus();
            }}
          >
            {t("search.see")}
          </button>
        ),
      },
    ];
  });
  const isWaiting = wantsText && (found.isFetching || settled !== text.trim());
  const message =
    text.trim() === "" && place !== "actions"
      ? t("search.prompt")
      : isWaiting && groups.length === 0
        ? t("search.searching")
        : wantsText && found.isError
          ? t("search.failed")
          : groups.length === 0
            ? t(withinRead && wantsText ? "search.nothingRead" : "search.nothing", { query: text.trim() })
            : undefined;

  return (
    <SearchPanel
      variant={variant}
      inputRef={input}
      label={t("search.title")}
      placeholder={t("search.placeholder")}
      value={text}
      onChange={setText}
      {...(variant === "dialog" && { hint: "Esc" })}
      enterHint={t("search.open")}
      filters={
        <>
          <ChipGroup
            hideLabel
            label={t("search.what")}
            options={places.map((value) => ({ value, label: t(`search.${value}`) }))}
            value={place}
            onChange={setPlace}
          />
          {wantsText && (
            <SwitchRow
              label={t("search.withinRead")}
              checked={withinRead}
              onChange={(searchWithinRead) => change({ searchWithinRead })}
            />
          )}
        </>
      }
      groups={groups}
      message={message}
    />
  );
}

/** What is already here: works, notes and places of the app. */
function useLocalResults(query: string, onDone: (() => void) | undefined) {
  const { t } = useTranslation();
  const { data: works } = useQuery(queries.works);
  const { list: notes } = useNotes();
  const { mode, toggle } = useColorMode();

  const found = useMemo(() => {
    const close = () => onDone?.();
    return {
      works: searchWorks(works ?? [], query).map(({ work, tag }): ResultRow => {
        const meta = [work.authors.join(", "), workLine(work, t)].filter(Boolean).join(". ");
        return {
          id: work.id,
          title: work.title,
          detail: tag ? t("search.byTag", { meta, tag }) : meta,
          cover: coverOf(work),
          link: withClick(workLink(work), close),
        };
      }),
      notes: notes
        .filter(({ note, anchor }) => query !== "" && hasWords(`${note} ${anchor.quote}`, query))
        .map((item): ResultRow => {
          const source = {
            work: item.workTitle,
            chapter: t("work.chapterShort", { number: item.chapterNumber }).toLocaleLowerCase(),
          };
          return {
            id: item.id,
            title: item.note || item.anchor.quote,
            detail: t(item.note ? "search.note" : "search.highlight", source),
            quote: item.note === "",
            icon: <StickyNote size="1.25rem" aria-hidden />,
            link: (
              <Link
                to="/read/$chapterId"
                params={{ chapterId: item.chapterId }}
                search={{ note: item.id }}
                onClick={close}
              />
            ),
          };
        }),
    };
  }, [works, notes, query, t, onDone]);

  const goTo = (id: string, place: string, icon: ReactElement, link: LinkElement) => ({
    id,
    title: t("search.goTo", { place }),
    icon,
    link: withClick(link, () => onDone?.()),
  });
  const actions: (ResultRow & { title: string })[] = [
    goTo("home", t("nav.home"), <House size="1.25rem" aria-hidden />, <Link to="/" />),
    goTo("library", t("nav.library"), <LibraryBig size="1.25rem" aria-hidden />, <Link to="/library" />),
    goTo("updates", t("nav.updates"), <Sparkles size="1.25rem" aria-hidden />, <Link to="/updates" />),
    goTo("lists", t("lists.title"), <ListVideo size="1.25rem" aria-hidden />, <Link to="/lists" />),
    goTo(
      "notes",
      t("notes.title"),
      <ChartNoAxesColumn size="1.25rem" aria-hidden />,
      <Link to="/activity/notes" />,
    ),
    {
      id: "mode",
      title: mode === "dark" ? t("nav.toLight") : t("nav.toDark"),
      icon: mode === "dark" ? <Sun size="1.25rem" aria-hidden /> : <Moon size="1.25rem" aria-hidden />,
      onSelect: toggle,
    },
  ];
  return { ...found, actions: actions.filter(({ title }) => fold(title).includes(fold(query))) };
}

const withClick = (link: LinkElement, onClick: () => void) => cloneElement(link, { onClick });

/** A value once it has stopped changing. */
function useSettled(value: string, wait: number) {
  const [settled, setSettled] = useState(value);
  useEffect(() => {
    const timer = window.setTimeout(() => setSettled(value), wait);
    return () => window.clearTimeout(timer);
  }, [value, wait]);
  return settled;
}
