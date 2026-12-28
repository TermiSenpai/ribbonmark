import type { EditorLabels } from "@app/editor";
import { insertions } from "@app/editor";
import { useMemo } from "react";
import { useTranslation } from "react-i18next";
import { useReaderLabels } from "../reading/use-reader-labels.ts";

/** Every text the editor shows by itself. */
export function useEditorLabels(): EditorLabels {
  const { t } = useTranslation();
  const reader = useReaderLabels();
  return useMemo(() => {
    const every = <K extends string>(names: readonly K[], text: (name: K) => string) =>
      Object.fromEntries(names.map((name) => [name, text(name)])) as Record<K, string>;
    const parts = ["image", "video", "audio", "gallery", "table", "callout"] as const;
    const kinds = ["letter", "chat", "system", "author-note", "spoiler", "details"] as const;
    return {
      reader,
      text: t("editor.text"),
      toolbar: t("editor.toolbar"),
      undo: t("editor.undo"),
      redo: t("editor.redo"),
      textType: t("editor.textType"),
      paragraph: t("editor.paragraph"),
      bold: t("editor.bold"),
      italic: t("editor.italic"),
      underline: t("editor.underline"),
      strike: t("editor.strike"),
      link: t("editor.link"),
      language: t("editor.language"),
      insert: t("editor.insert"),
      more: t("editor.more"),
      nothingFound: t("editor.nothingFound"),
      insertions: every(insertions, (name) => t(`editor.insertions.${name}`)),
      insertionWords: every(insertions, (name) => t(`editor.words.${name}`)),
      callouts: every(kinds, (kind) => t(`editor.insertions.${kind}`)),
      upload: {
        progress: (name, percent) => t("editor.uploadProgress", { name, percent }),
        cancel: t("editor.uploadCancel"),
      },
      linkDialog: {
        title: t("editor.linkTitle"),
        address: t("editor.linkAddress"),
        invalid: t("editor.linkInvalid"),
        save: t("editor.linkSave"),
        remove: t("editor.linkRemove"),
        cancel: t("editor.cancel"),
      },
      languageDialog: {
        title: t("editor.languageTitle"),
        text: t("editor.languageText"),
        language: t("data.language"),
        none: t("editor.languageNone"),
        save: t("editor.languageSave"),
        cancel: t("editor.cancel"),
      },
      details: {
        title: every(parts, (part) => t(`editor.titles.${part}`)),
        edit: t("editor.editDetails"),
        alt: t("editor.alt"),
        altHint: t("editor.altHint"),
        name: t("editor.name"),
        caption: t("editor.caption"),
        credit: t("editor.credit"),
        written: t("editor.written"),
        writtenHint: t("editor.writtenHint"),
        placement: t("editor.placement"),
        placements: every(["column", "wide", "plate"], (name) => t(`editor.placements.${name}`)),
        spoiler: t("editor.spoiler"),
        spoilerHint: t("editor.spoilerHint"),
        replace: t("editor.replace"),
        poster: t("editor.poster"),
        addPoster: t("editor.addPoster"),
        captions: t("editor.captions"),
        addCaptions: t("editor.addCaptions"),
        removeCaptions: t("editor.removeCaptions"),
        remove: every(parts, (part) => t(`editor.removes.${part}`)),
        picture: (number) => t("editor.picture", { number }),
        addPictures: t("editor.addPictures"),
        moveHandle: (name) => t("editor.moveHandle", { name }),
        moved: (name, place, total) => t("editor.moved", { name, place, total }),
        removePicture: (name) => t("editor.removePicture", { name }),
        calloutKind: t("editor.calloutKind"),
        calloutTitle: t("editor.calloutTitle"),
        calloutTitleHint: t("editor.calloutTitleHint"),
        rowAbove: t("editor.rowAbove"),
        rowBelow: t("editor.rowBelow"),
        columnBefore: t("editor.columnBefore"),
        columnAfter: t("editor.columnAfter"),
        removeRow: t("editor.removeRow"),
        removeColumn: t("editor.removeColumn"),
        uploading: t("editor.uploading"),
      },
    };
  }, [t, reader]);
}
