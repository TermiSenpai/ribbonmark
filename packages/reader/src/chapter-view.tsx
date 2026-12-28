import { type Block, blockText, type ContentDocument, type Footnote } from "@app/content";
import { type CSSProperties, memo, type ReactNode, type Ref, useId, useMemo } from "react";
import styles from "./chapter-view.module.css";
import { InlineView, type NoteLink } from "./inline-view.tsx";
import type { ReaderLabels } from "./labels.ts";
import { MediaView } from "./media-view.tsx";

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
  const { document, title, eyebrow, language, labels, assetUrl, ref } = props;
  const base = useId();
  const note = useMemo((): NoteLink => {
    const order = new Map(document.footnotes.map((item, index) => [item.id, index + 1]));
    return (id) => ({
      number: order.get(id) ?? 0,
      label: labels.footnote(String(order.get(id) ?? id)),
      id: `${base}-ref-${id}`,
      onOpen: () => focusOn(`${base}-note-${id}`),
    });
  }, [document, labels, base]);
  const context = { labels, assetUrl, note };

  return (
    <article ref={ref} className={styles.chapter} lang={language}>
      <header className={styles.header}>
        {eyebrow && <p>{eyebrow}</p>}
        <h1>{title}</h1>
      </header>
      {document.blocks.map((block) => (
        <BlockView key={block.id} block={block} {...context} />
      ))}
      {document.footnotes.length > 0 && <Footnotes base={base} notes={document.footnotes} {...context} />}
    </article>
  );
});

type Context = { labels: ReaderLabels; assetUrl: (src: string) => string; note: NoteLink };

function BlockView({ block, ...context }: { block: Block } & Context): ReactNode {
  const { labels, note } = context;
  const text = { "data-block-id": block.id, "data-text": "" };
  const place = { "data-block-id": block.id };
  const children = (blocks: Block[]) =>
    blocks.map((child) => <BlockView key={child.id} block={child} {...context} />);

  switch (block.type) {
    case "paragraph":
      return (
        <p {...text} className={styles.paragraph}>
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
    case "callout":
      if (block.kind === "details" || block.kind === "spoiler") {
        return (
          <details className={styles.callout} data-kind={block.kind}>
            <summary>{block.title ?? labels.callout[block.kind]}</summary>
            {children(block.blocks)}
          </details>
        );
      }
      return (
        <aside
          className={styles.callout}
          data-kind={block.kind}
          aria-label={block.title ?? labels.callout[block.kind]}
        >
          {block.title && <p className={styles.calloutTitle}>{block.title}</p>}
          {children(block.blocks)}
        </aside>
      );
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
    case "media":
      return (
        <div {...place}>
          <MediaView media={block.media} assetUrl={context.assetUrl} labels={labels} />
        </div>
      );
    case "gallery":
      return (
        <div {...place} className={styles.gallery}>
          {block.items.map((item, index) => (
            <MediaView
              key={`${index}-${item.src}`}
              media={item}
              assetUrl={context.assetUrl}
              labels={labels}
            />
          ))}
        </div>
      );
    case "unknown":
      return (
        <p {...place} className={styles.unsupported}>
          {labels.unsupported}
        </p>
      );
  }
}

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
