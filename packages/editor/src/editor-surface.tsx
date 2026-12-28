import { Gallery, MediaView, ReaderContext, type ReaderTools } from "@app/reader";
import { Button, IconButton, ProgressBar } from "@app/ui";
import { SlidersHorizontal, X } from "lucide-react";
import { type ReactNode, useEffect, useMemo, useRef } from "react";
import { createPortal } from "react-dom";
import type { ChapterEditor, IslandContent } from "./chapter-editor.ts";
import styles from "./editor.module.css";
import type { EditorLabels, Insertion } from "./labels.ts";
import { SlashMenu } from "./slash-menu.tsx";
import { useIslands } from "./use-editor.ts";

/** Where the chapter is written, with the look it has when it is read. */
export function EditorSurface({
  editor,
  labels,
  language,
  assetUrl,
  stillUrl,
  onInsert,
  onDetails,
  children,
}: {
  editor: ChapterEditor;
  labels: EditorLabels;
  language: string;
  assetUrl: (src: string) => string;
  stillUrl: (src: string) => string;
  onInsert: (name: Insertion) => void;
  /** Opens the panel with the details of what is chosen, where it is not always in view. */
  onDetails: () => void;
  /** The title, above the text. */
  children?: ReactNode;
}) {
  const place = useRef<HTMLDivElement>(null);
  const islands = useIslands(editor);

  useEffect(
    () =>
      editor.mount(place.current!, {
        role: "textbox",
        "aria-multiline": "true",
        "aria-label": labels.text,
        lang: language,
        spellcheck: "true",
      }),
    [editor, labels.text, language],
  );

  const tools = useMemo(
    (): ReaderTools => ({
      labels: labels.reader,
      assetUrl,
      stillUrl,
      animationsPaused: false,
      openPicture: () => {},
      reportSound: () => {},
    }),
    [labels.reader, assetUrl, stillUrl],
  );

  return (
    <div
      className={styles.surface}
      style={
        Object.fromEntries(
          Object.entries(labels.callouts).map(([kind, name]) => [`--name-${kind}`, JSON.stringify(name)]),
        ) as Record<string, string>
      }
    >
      {children}
      <div ref={place} className={styles.text} data-notes={labels.reader.footnotes} />
      <SlashMenu editor={editor} labels={labels} onChoose={onInsert} />
      <ReaderContext value={tools}>
        {islands.map(({ key, dom, content }) =>
          createPortal(<IslandView content={content} labels={labels} onDetails={onDetails} />, dom, key),
        )}
      </ReaderContext>
    </div>
  );
}

function IslandView({
  content,
  labels,
  onDetails,
}: {
  content: IslandContent;
  labels: EditorLabels;
  onDetails: () => void;
}) {
  if (content.type === "upload") return <UploadView {...content} labels={labels} />;
  if (content.type === "unknown") return <p className={styles.unknown}>{labels.reader.unsupported}</p>;
  // Pictures would open the viewer; here touching them chooses them.
  const isPicture = content.type === "gallery" || content.media.kind === "image";
  return (
    <div
      className={styles.island}
      data-placement={content.type === "media" ? content.media.placement : undefined}
      data-spoiler={(content.type === "media" && content.media.spoiler) || undefined}
    >
      <div inert={isPicture}>
        {content.type === "media" ? (
          <MediaView key={content.media.src} media={content.media} pictureKey={content.id} />
        ) : (
          <Gallery blockId={content.id} items={content.items} />
        )}
      </div>
      {content.selected && (
        <Button className={styles.edit} variant="outline" onClick={onDetails}>
          <SlidersHorizontal size="1.125rem" aria-hidden />
          {labels.details.edit}
        </Button>
      )}
    </div>
  );
}

function UploadView({
  name,
  progress,
  cancel,
  labels,
}: Extract<IslandContent, { type: "upload" }> & { labels: EditorLabels }) {
  const percent = `${Math.round(progress * 100)} %`;
  return (
    <div className={styles.upload}>
      <span>{name}</span>
      <ProgressBar value={progress} label={labels.upload.progress(name, percent)} />
      <IconButton label={labels.upload.cancel} onClick={cancel}>
        <X size="1.125rem" aria-hidden />
      </IconButton>
    </div>
  );
}
