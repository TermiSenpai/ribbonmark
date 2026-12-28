import { Button, Dialog, SelectField, TextField } from "@app/ui";
import { type ReactNode, useEffect, useId, useState } from "react";
import type { ChapterEditor } from "./chapter-editor.ts";
import { linkAt, setLanguage, setLink } from "./commands.ts";
import { pickFor } from "./details.tsx";
import { insert } from "./insertions.tsx";
import type { EditorLabels, Insertion } from "./labels.ts";
import { schema } from "./schema.ts";

const LANGUAGES = ["en", "fr", "de", "it", "pt", "ca", "gl", "eu", "la", "ja", "ko", "zh", "ru", "ar", "es"];

/** What the tools of the editor do when they need to ask something first. */
export function useWriting({
  editor,
  labels,
  createId,
  uiLanguage,
}: {
  editor: ChapterEditor;
  labels: EditorLabels;
  createId: () => string;
  /** For the names of the languages. */
  uiLanguage: string;
}): {
  insert: (name: Insertion) => void;
  openLink: () => void;
  openLanguage: () => void;
  /** Goes anywhere in the page. */
  dialogs: ReactNode;
} {
  const [open, setOpen] = useState<"link" | "language" | null>(null);
  const close = () => {
    setOpen(null);
    editor.focus();
  };

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      const isInText = event.target instanceof Element && event.target.closest(".ProseMirror");
      if (!isInText || event.key.toLowerCase() !== "k" || !(event.ctrlKey || event.metaKey)) return;
      event.preventDefault();
      event.stopPropagation();
      setOpen("link");
    };
    // Before the shortcuts of the app, which use the same keys to search.
    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
  }, []);

  return {
    insert: (name) =>
      void insert(editor, name, createId, async (kind) => {
        const files = await pickFor(kind);
        editor.focus();
        await editor.addFiles(files, { asGallery: kind === "gallery" });
      }),
    openLink: () => setOpen("link"),
    openLanguage: () => setOpen("language"),
    dialogs:
      open === "link" ? (
        <LinkDialog editor={editor} labels={labels.linkDialog} onClose={close} />
      ) : open === "language" ? (
        <LanguageDialog
          editor={editor}
          labels={labels.languageDialog}
          uiLanguage={uiLanguage}
          onClose={close}
        />
      ) : null,
  };
}

function LinkDialog({
  editor,
  labels,
  onClose,
}: {
  editor: ChapterEditor;
  labels: EditorLabels["linkDialog"];
  onClose: () => void;
}) {
  const [current] = useState(() => linkAt(editor.state.selection.$from));
  const [address, setAddress] = useState<string>(current?.mark.attrs.href ?? "");
  const [isWrong, setIsWrong] = useState(false);
  const form = useId();
  return (
    <Dialog
      title={labels.title}
      onClose={onClose}
      actions={
        <>
          {current && (
            <Button
              variant="danger"
              onClick={() => {
                editor.run(setLink(null));
                onClose();
              }}
            >
              {labels.remove}
            </Button>
          )}
          <Button onClick={onClose}>{labels.cancel}</Button>
          <Button variant="primary" type="submit" form={form}>
            {labels.save}
          </Button>
        </>
      }
    >
      <form
        id={form}
        noValidate
        onSubmit={(event) => {
          event.preventDefault();
          if (editor.run(setLink(address))) onClose();
          else setIsWrong(true);
        }}
      >
        <TextField
          label={labels.address}
          type="url"
          inputMode="url"
          autoComplete="off"
          autoFocus
          value={address}
          error={isWrong ? labels.invalid : undefined}
          onChange={(value) => {
            setAddress(value);
            setIsWrong(false);
          }}
        />
      </form>
    </Dialog>
  );
}

function LanguageDialog({
  editor,
  labels,
  uiLanguage,
  onClose,
}: {
  editor: ChapterEditor;
  labels: EditorLabels["languageDialog"];
  uiLanguage: string;
  onClose: () => void;
}) {
  const [lang, setLang] = useState<string>(() => {
    const { $from } = editor.state.selection;
    const mark = schema.marks.language.isInSet($from.nodeAfter?.marks ?? []);
    return mark?.attrs.lang ?? "";
  });
  const names = new Intl.DisplayNames(uiLanguage, { type: "language" });
  const options = [
    { value: "", label: labels.none },
    ...LANGUAGES.map((value) => ({ value, label: names.of(value) ?? value })).sort((a, b) =>
      a.label.localeCompare(b.label, uiLanguage),
    ),
  ];
  return (
    <Dialog
      title={labels.title}
      text={labels.text}
      onClose={onClose}
      actions={
        <>
          <Button onClick={onClose}>{labels.cancel}</Button>
          <Button
            variant="primary"
            onClick={() => {
              editor.run(setLanguage(lang || null));
              onClose();
            }}
          >
            {labels.save}
          </Button>
        </>
      }
    >
      <SelectField label={labels.language} value={lang} options={options} onChange={setLang} />
    </Dialog>
  );
}
