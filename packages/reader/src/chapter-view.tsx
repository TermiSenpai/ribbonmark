import { type Block, blockText, type ContentDocument, type Footnote } from "@app/content";
import { ChevronRight, EyeOff } from "lucide-react";
import {
  type CSSProperties,
  memo,
  type ReactNode,
  type Ref,
  type SyntheticEvent,
  useId,
  useMemo,
  useRef,
} from "react";
import styles from "./chapter-view.module.css";
import { ChatMessage, chatSides } from "./chat.tsx";
import { Gallery } from "./gallery.tsx";
import { InlineView, type NoteLink } from "./inline-view.tsx";
import type { ReaderLabels } from "./labels.ts";
import { MediaView } from "./media-view.tsx";
import { type ViewerHandle, ViewerHost } from "./media-viewer.tsx";
import { type NoteHandle, NotePopover } from "./note-popover.tsx";
import { pictureKey } from "./pictures.ts";
import { ReaderContext, type ReaderTools, type Sound } from "./reader-context.ts";

export type Typography = {
  /** Pixels at the normal text size of the browser. */
  size: number;
  /** Letters per line. */
  measure: number;
  lineHeight: number;
  font: "read" | "ui";
  paragraphs: "spaced" | "indented";
};

export type ChapterViewProps = {
  document: ContentDocument;
  title: string;
  eyebrow?: string | undefined;
  language: string;
  labels: ReaderLabels;
  /** Address of a media source. The reader itself knows nothing about the server. */
  assetUrl: (src: string) => string;
  /** Address of the first frame of an animation. */
  stillUrl: (src: string) => string;
  /** What the picture viewer says on top. */
  viewerTitle: string;
  /** Once a chapter is read, the viewer has no reason to hide its last pictures. */
  finished?: boolean;
  animationsPaused?: boolean;
  /** The sound that is playing, so that it can be stopped from anywhere. */
  onSound?: (sound: Sound | null) => void;
  ref?: Ref<HTMLElement>;
};

/** Reader measures, for the element that holds the chapter and whatever goes with it. */
export function typographyStyle({ size, measure, lineHeight, font }: Typography): CSSProperties {
  return {
    "--read-size": `${size / 16}rem`,
    "--read-measure": measure,
    "--read-leading": lineHeight,
    "--read-font": `var(--font-${font})`,
  } as CSSProperties;
}

export const ChapterView = memo(function ChapterView(props: ChapterViewProps) {
  const { document, title, eyebrow, language, labels, assetUrl, stillUrl, onSound, ref } = props;
  const { viewerTitle, finished = false, animationsPaused = false } = props;
  const base = useId();
  const viewer = useRef<ViewerHandle>(null);
  const popover = useRef<NoteHandle>(null);
  const soundSource = useRef<HTMLMediaElement | null>(null);

  const note = useMemo((): NoteLink => {
    const order = new Map(document.footnotes.map((item, index) => [item.id, index + 1]));
    return (id) => ({
      number: order.get(id) ?? 0,
      label: labels.footnote(String(order.get(id) ?? id)),
      id: `${base}-ref-${id}`,
      onOpen: (from) => popover.current?.open(id, from),
    });
  }, [document, labels, base]);
  const tools = useMemo(
    (): ReaderTools => ({
      labels,
      assetUrl,
      stillUrl,
      animationsPaused,
      openPicture: (key, from) => viewer.current?.open(key, from),
      reportSound: (source, sound) => {
        // The one that was stopped by another has nothing more to say.
        if (sound?.playing) soundSource.current = source;
        if (soundSource.current === source) onSound?.(sound);
      },
    }),
    [labels, assetUrl, stillUrl, animationsPaused, onSound],
  );
  const context = { labels, note };

  return (
    <ReaderContext value={tools}>
      <article ref={ref} className={styles.chapter} lang={language} onPlayCapture={silenceOthers}>
        <header className={styles.header}>
          {eyebrow && <p>{eyebrow}</p>}
          <h1>{title}</h1>
        </header>
        {document.blocks.map((block) => (
          <BlockView key={block.id} block={block} {...context} />
        ))}
        {document.footnotes.length > 0 && <Footnotes base={base} notes={document.footnotes} {...context} />}
      </article>
      <NotePopover ref={popover} language={language}>
        {(id) =>
          document.footnotes
            .find((item) => item.id === id)
            ?.blocks.map((block) => <BlockView key={block.id} block={block} {...context} />)
        }
      </NotePopover>
      <ViewerHost ref={viewer} document={document} title={viewerTitle} finished={finished} />
    </ReaderContext>
  );
});

function silenceOthers({ currentTarget, target }: SyntheticEvent<HTMLElement>) {
  for (const media of currentTarget.querySelectorAll<HTMLMediaElement>("video, audio")) {
    if (media !== target) media.pause();
  }
}

type Context = { labels: ReaderLabels; note: NoteLink };

function BlockView({
  block,
  isSignature,
  ...context
}: { block: Block; isSignature?: boolean } & Context): ReactNode {
  const { labels, note } = context;
  const text = { "data-block-id": block.id, "data-text": "" };
  const place = { "data-block-id": block.id };
  const children = (blocks: Block[]) =>
    blocks.map((child) => <BlockView key={child.id} block={child} {...context} />);

  switch (block.type) {
    case "paragraph":
      return (
        <p {...text} className={styles.paragraph} data-signature={isSignature || undefined}>
          <InlineView content={block.content} note={note} />
        </p>
      );
    case "heading": {
      const Tag = `h${block.level}` as const;
      return (
        <Tag {...text} className={styles.heading}>
          <InlineView content={block.content} note={note} />
        </Tag>
      );
    }
    case "verse":
      return (
        <p {...text} className={styles.verse}>
          <InlineView content={block.content} note={note} />
        </p>
      );
    case "code":
      return (
        <pre {...text} className={styles.code}>
          {block.text}
        </pre>
      );
    case "sceneBreak":
      return <hr {...place} className={styles.sceneBreak} />;
    case "quote":
      return <blockquote className={styles.quote}>{children(block.blocks)}</blockquote>;
    case "list": {
      const Tag = block.ordered ? "ol" : "ul";
      return (
        <Tag
          className={styles.list}
          {...(block.ordered && block.start !== undefined ? { start: block.start } : {})}
        >
          {block.items.map((item, index) => (
            <li key={item[0]?.id ?? `${index}`}>{children(item)}</li>
          ))}
        </Tag>
      );
    }
    case "callout": {
      const title = block.title ?? labels.callout[block.kind];
      if (block.kind === "details" || block.kind === "spoiler") {
        return (
          <Cover kind={block.kind} title={title}>
            {children(block.blocks)}
          </Cover>
        );
      }
      const sides = block.kind === "chat" ? chatSides(block.blocks) : [];
      return (
        <aside className={styles.callout} data-kind={block.kind} aria-label={title}>
          {(block.title || block.kind === "author-note") && <p className={styles.calloutTitle}>{title}</p>}
          {block.blocks.map((child, index) => {
            const isLast = index === block.blocks.length - 1;
            if (block.kind === "chat" && child.type === "paragraph") {
              return <ChatMessage key={child.id} block={child} side={sides[index]!} note={note} />;
            }
            return (
              <BlockView
                key={child.id}
                block={child}
                {...context}
                isSignature={block.kind === "letter" && index > 0 && isLast && isAllItalic(child)}
              />
            );
          })}
        </aside>
      );
    }
    case "table":
      return (
        <section
          {...place}
          className={styles.table}
          // biome-ignore lint/a11y/noNoninteractiveTabindex: a wide table has to be scrollable with the keyboard.
          tabIndex={0}
          aria-label={blockText(block).split("\n")[0]}
        >
          <table>
            <thead>
              <tr>
                {block.header.map((cell, index) => (
                  <th key={`${index}`} scope="col">
                    <InlineView content={cell} note={note} />
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {block.rows.map((row, index) => (
                <tr key={`${index}`}>
                  {row.map((cell, column) => (
                    <td key={`${column}`}>
                      <InlineView content={cell} note={note} />
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </section>
      );
    case "media": {
      const view = <MediaView media={block.media} pictureKey={pictureKey(block.id)} />;
      return (
        <div {...place} data-placement={block.media.placement} className={styles.media}>
          {block.media.spoiler ? (
            <Cover kind="spoiler" title={labels.callout.spoiler}>
              {view}
            </Cover>
          ) : (
            view
          )}
        </div>
      );
    }
    case "gallery": {
      const view = <Gallery blockId={block.id} items={block.items} />;
      return (
        <div {...place}>
          {block.items.some((item) => item.spoiler) ? (
            <Cover kind="spoiler" title={labels.callout.spoiler}>
              {view}
            </Cover>
          ) : (
            view
          )}
        </div>
      );
    }
    case "unknown":
      return (
        <p {...place} className={styles.unsupported}>
          {labels.unsupported}
        </p>
      );
  }
}

/** Something that stays closed until the reader asks for it. */
function Cover({
  kind,
  title,
  children,
}: {
  kind: "spoiler" | "details";
  title: string;
  children: ReactNode;
}) {
  return (
    <details className={styles.cover} data-kind={kind}>
      <summary>
        {kind === "spoiler" ? <EyeOff size={18} aria-hidden /> : <ChevronRight size={18} aria-hidden />}
        {title}
      </summary>
      <div className={styles.covered}>{children}</div>
    </details>
  );
}

const isAllItalic = (block: Block) =>
  block.type === "paragraph" &&
  block.content.every(
    (inline) => inline.type === "text" && inline.marks?.some((mark) => mark.type === "italic"),
  );

function Footnotes({ base, notes, ...context }: { base: string; notes: Footnote[] } & Context) {
  return (
    <section className={styles.notes} aria-label={context.labels.footnotes}>
      <ol>
        {notes.map((item) => (
          <li key={item.id} id={`${base}-note-${item.id}`} tabIndex={-1}>
            {item.blocks.map((block) => (
              <BlockView key={block.id} block={block} {...context} />
            ))}
            <button
              type="button"
              className={styles.noteBack}
              onClick={() => focusOn(`${base}-ref-${item.id}`)}
            >
              {context.labels.backToText}
            </button>
          </li>
        ))}
      </ol>
    </section>
  );
}

function focusOn(id: string) {
  const element = document.getElementById(id);
  element?.scrollIntoView({ block: "center" });
  element?.focus({ preventScroll: true });
}
