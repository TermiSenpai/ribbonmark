import type { Media, Placement } from "@app/content";
import { calloutKinds } from "@app/content";
import { Button, IconButton, ReorderList, SelectField, SwitchRow, TextAreaField, TextField } from "@app/ui";
import {
  BetweenHorizontalEnd,
  BetweenHorizontalStart,
  BetweenVerticalEnd,
  BetweenVerticalStart,
  Captions,
  ImagePlus,
  ImageUp,
  type LucideIcon,
  RefreshCw,
  Trash2,
  X,
} from "lucide-react";
import type { Command } from "prosemirror-state";
import {
  addColumnAfter,
  addColumnBefore,
  addRowAfter,
  addRowBefore,
  deleteColumn,
  deleteRow,
  deleteTable,
} from "prosemirror-tables";
import { useState } from "react";
import { type ChapterEditor, type Target, toMedia, type UploadedFile } from "./chapter-editor.ts";
import styles from "./editor.module.css";
import { accepts, type FileKind } from "./insertions.tsx";
import type { EditorLabels } from "./labels.ts";

type Props = {
  editor: ChapterEditor;
  labels: EditorLabels;
  assetUrl: (src: string) => string;
  stillUrl: (src: string) => string;
  onUploadError: (file: File, error: unknown) => void;
};

export const detailsTitle = (target: Target, labels: EditorLabels) =>
  labels.details.title[target.type === "media" ? target.media.kind : target.type];

/** Everything about the picture, sound, table or letter that is chosen, apart from its text. */
export function EditorDetails({ target, ...props }: Props & { target: Target }) {
  switch (target.type) {
    case "media":
      return <MediaDetails key={target.position} target={target} {...props} />;
    case "gallery":
      return <GalleryDetails key={target.position} target={target} {...props} />;
    case "table":
      return <TableDetails {...props} />;
    case "callout":
      return <CalloutDetails target={target} {...props} />;
  }
}

/** Leaves a field out when it says nothing, so that the document stays as small as it can be. */
function withField<K extends "caption" | "credit" | "text" | "placement" | "spoiler" | "poster" | "captions">(
  media: Media,
  name: K,
  value: string | boolean | undefined,
): Media {
  const { [name]: _, ...rest } = media as Media & Record<K, unknown>;
  return (value ? { ...rest, [name]: value } : rest) as Media;
}

/** Sends one file and tells how it goes. */
function useOneUpload({ editor, onUploadError }: Pick<Props, "editor" | "onUploadError">) {
  const [isBusy, setIsBusy] = useState(false);
  const upload = async (file: File, use: (uploaded: UploadedFile) => void) => {
    setIsBusy(true);
    try {
      use(await editor.upload(file, { signal: new AbortController().signal, onProgress: () => {} }));
    } catch (error) {
      onUploadError(file, error);
    } finally {
      setIsBusy(false);
    }
  };
  return { isBusy, upload };
}

function MediaDetails({
  editor,
  labels,
  target,
  ...props
}: Props & { target: Extract<Target, { type: "media" }> }) {
  const { media, position } = target;
  const text = labels.details;
  const { isBusy, upload } = useOneUpload({ editor, ...props });
  const change = (next: Media) => editor.change(position, "media", next);
  const isSound = media.kind === "audio";

  return (
    <div className={styles.details}>
      <TextAreaField
        label={isSound ? text.name : text.alt}
        hint={isSound ? undefined : text.altHint}
        value={media.alt}
        onChange={(alt) => change({ ...media, alt })}
      />
      <TextAreaField
        label={text.caption}
        value={media.caption ?? ""}
        onChange={(caption) => change(withField(media, "caption", caption))}
      />
      <TextField
        label={text.credit}
        value={media.credit ?? ""}
        onChange={(credit) => change(withField(media, "credit", credit))}
      />
      {media.kind === "image" && (
        <TextAreaField
          label={text.written}
          hint={text.writtenHint}
          value={media.text ?? ""}
          onChange={(written) => change(withField(media, "text", written))}
        />
      )}
      {!isSound && (
        <SelectField
          label={text.placement}
          value={media.placement ?? "column"}
          options={(["column", "wide", "plate"] as const).map((value) => ({
            value,
            label: text.placements[value],
          }))}
          onChange={(value: Placement) =>
            change(withField(media, "placement", value === "column" ? undefined : value))
          }
        />
      )}
      {!isSound && (
        <SwitchRow
          label={text.spoiler}
          text={text.spoilerHint}
          checked={media.spoiler ?? false}
          onChange={(spoiler) => change(withField(media, "spoiler", spoiler))}
        />
      )}
      {media.kind === "video" && (
        <>
          <FileButton
            icon={ImageUp}
            accept={accepts.image}
            disabled={isBusy}
            onFile={(file) => upload(file, ({ src }) => change(withField(media, "poster", src)))}
          >
            {media.poster ? text.poster : text.addPoster}
          </FileButton>
          <div className={styles.pair}>
            <FileButton
              icon={Captions}
              accept={accepts.captions}
              disabled={isBusy}
              onFile={(file) => upload(file, ({ src }) => change(withField(media, "captions", src)))}
            >
              {media.captions ? text.captions : text.addCaptions}
            </FileButton>
            {media.captions && (
              <IconButton
                label={text.removeCaptions}
                onClick={() => change(withField(media, "captions", undefined))}
              >
                <X size="1.125rem" aria-hidden />
              </IconButton>
            )}
          </div>
        </>
      )}
      <FileButton
        icon={RefreshCw}
        accept={accepts[media.kind]}
        disabled={isBusy}
        onFile={(file) =>
          upload(file, (uploaded) => {
            const next = toMedia(uploaded, file);
            if (next?.kind !== media.kind) return;
            // What was written about it stays; what only belonged to the other file goes.
            const { alt, caption, credit, placement, spoiler } = media;
            const kept = { alt, caption, credit, placement, spoiler };
            change({ ...next, ...(JSON.parse(JSON.stringify(kept)) as typeof next) });
          })
        }
      >
        {isBusy ? text.uploading : text.replace}
      </FileButton>
      <Button variant="danger" onClick={() => editor.remove(position)}>
        <Trash2 size="1.125rem" aria-hidden />
        {text.remove[media.kind]}
      </Button>
    </div>
  );
}

function GalleryDetails({
  editor,
  labels,
  target,
  assetUrl,
  stillUrl,
  ...props
}: Props & { target: Extract<Target, { type: "gallery" }> }) {
  const { items, position } = target;
  const text = labels.details;
  const { isBusy, upload } = useOneUpload({ editor, ...props });
  const change = (next: Media[]) => editor.change(position, "items", next);
  const name = (item: Media, index: number) => item.alt || text.picture(index + 1);
  // The same picture can be twice: its order tells them apart.
  const idOf = (index: number) => {
    const { src } = items[index]!;
    return `${src}#${items.slice(0, index).filter((item) => item.src === src).length}`;
  };

  return (
    <div className={styles.details}>
      <ReorderList
        labels={{ handle: text.moveHandle, moved: text.moved }}
        items={items.map((item, index) => ({
          id: idOf(index),
          name: name(item, index),
          content: (
            <div className={styles.picture}>
              <img
                src={item.kind === "image" && item.animated ? stillUrl(item.src) : assetUrl(item.src)}
                alt=""
                loading="lazy"
              />
              <TextAreaField
                label={text.alt}
                value={item.alt}
                onChange={(alt) =>
                  change(items.map((other, place) => (place === index ? { ...other, alt } : other)))
                }
              />
              <IconButton
                label={text.removePicture(name(item, index))}
                disabled={items.length === 1}
                onClick={() => change(items.filter((_, place) => place !== index))}
              >
                <X size="1.125rem" aria-hidden />
              </IconButton>
            </div>
          ),
        }))}
        onMove={(id, to) => {
          const from = items.findIndex((_, index) => idOf(index) === id);
          const next = items.toSpliced(from, 1);
          change(next.toSpliced(to, 0, items[from]!));
        }}
      />
      <SwitchRow
        label={text.spoiler}
        text={text.spoilerHint}
        checked={items.some((item) => item.spoiler)}
        onChange={(spoiler) => change(items.map((item) => withField(item, "spoiler", spoiler)))}
      />
      <FileButton
        icon={ImagePlus}
        accept={accepts.gallery}
        disabled={isBusy}
        onFile={(file) =>
          upload(file, (uploaded) => {
            const added = toMedia(uploaded, file);
            const now = editor.target();
            if (added && now?.type === "gallery") {
              editor.change(now.position, "items", [...now.items, added]);
            }
          })
        }
      >
        {isBusy ? text.uploading : text.addPictures}
      </FileButton>
      <Button variant="danger" onClick={() => editor.remove(position)}>
        <Trash2 size="1.125rem" aria-hidden />
        {text.remove.gallery}
      </Button>
    </div>
  );
}

function TableDetails({ editor, labels }: Props) {
  const text = labels.details;
  const actions: [string, LucideIcon, Command][] = [
    [text.rowAbove, BetweenHorizontalStart, addRowBefore],
    [text.rowBelow, BetweenHorizontalEnd, addRowAfter],
    [text.columnBefore, BetweenVerticalStart, addColumnBefore],
    [text.columnAfter, BetweenVerticalEnd, addColumnAfter],
    [text.removeRow, X, deleteRow],
    [text.removeColumn, X, deleteColumn],
  ];
  return (
    <div className={styles.details}>
      {actions.map(([label, Icon, command]) => (
        <Button key={label} variant="secondary" onClick={() => editor.perform(command)}>
          <Icon size="1.125rem" aria-hidden />
          {label}
        </Button>
      ))}
      <Button variant="danger" onClick={() => editor.perform(deleteTable)}>
        <Trash2 size="1.125rem" aria-hidden />
        {text.remove.table}
      </Button>
    </div>
  );
}

function CalloutDetails({
  editor,
  labels,
  target,
}: Props & { target: Extract<Target, { type: "callout" }> }) {
  const { kind, title, position } = target;
  const text = labels.details;
  return (
    <div className={styles.details}>
      <SelectField
        label={text.calloutKind}
        value={kind}
        options={calloutKinds.map((value) => ({ value, label: labels.callouts[value] }))}
        onChange={(value) => editor.change(position, "kind", value)}
      />
      <TextField
        label={text.calloutTitle}
        hint={text.calloutTitleHint}
        value={title ?? ""}
        onChange={(value) => editor.change(position, "title", value || null)}
      />
      <Button variant="danger" onClick={() => editor.remove(position)}>
        <Trash2 size="1.125rem" aria-hidden />
        {text.remove.callout}
      </Button>
    </div>
  );
}

/** A button that asks for a file. */
function FileButton({
  icon: Icon,
  accept,
  disabled,
  onFile,
  children,
}: {
  icon: LucideIcon;
  accept: string;
  disabled: boolean;
  onFile: (file: File) => void;
  children: string;
}) {
  return (
    <Button
      variant="secondary"
      disabled={disabled}
      onClick={async () => {
        const [file] = await pickFiles(accept, false);
        if (file) onFile(file);
      }}
    >
      <Icon size="1.125rem" aria-hidden />
      {children}
    </Button>
  );
}

/** Opens the file chooser of the system. Without a choice the list is empty. */
export function pickFiles(accept: string, multiple: boolean): Promise<File[]> {
  return new Promise((resolve) => {
    const input = document.createElement("input");
    input.type = "file";
    input.accept = accept;
    input.multiple = multiple;
    input.addEventListener("change", () => resolve([...(input.files ?? [])]));
    input.addEventListener("cancel", () => resolve([]));
    input.click();
  });
}

export const pickFor = (kind: FileKind) => pickFiles(accepts[kind], kind === "image" || kind === "gallery");
