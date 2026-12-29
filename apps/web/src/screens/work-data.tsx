import { Button, ButtonLink, DataList, ListRows, Panel } from "@app/ui";
import { Link } from "@tanstack/react-router";
import { FileAudio, FileImage, FileText, FileVideo, PenLine, Subtitles } from "lucide-react";
import { useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import { useAccount } from "../account/session.ts";
import { capitalize } from "../connectors/activity.ts";
import { fileKind, sizeText } from "../connectors/files.ts";
import { kindText, statusText } from "../i18n.ts";
import styles from "./work.module.css";
import { useOpenWork } from "./work.tsx";
import { WorkFollowing } from "./work-following.tsx";

const FILES = 8;
const icons = {
  text: FileText,
  image: FileImage,
  video: FileVideo,
  audio: FileAudio,
  captions: Subtitles,
};

/** What is known of a work, and where it is read from. */
export function WorkData() {
  const { t, i18n } = useTranslation();
  const work = useOpenWork();
  const { canEdit } = useAccount();
  const [isWhole, setWhole] = useState(false);
  const { language } = i18n;
  const format = useMemo(
    () => ({
      language: new Intl.DisplayNames(language, { type: "language" }),
      number: new Intl.NumberFormat(language),
      date: new Intl.DateTimeFormat(language, { dateStyle: "long" }),
      moment: new Intl.DateTimeFormat(language, {
        day: "numeric",
        month: "short",
        hour: "2-digit",
        minute: "2-digit",
      }),
    }),
    [language],
  );
  const { series, seriesNumber } = work;
  const filters = (key: "author" | "genre" | "tag", values: string[]) =>
    values.map((value, index) => (
      <span key={value}>
        {index > 0 && ", "}
        <Link to="/library" search={{ [key]: [value] }}>
          {value}
        </Link>
      </span>
    ));
  const items = [
    { label: t("data.originalTitle"), value: work.originalTitle },
    { label: t("data.authors"), value: work.authors.length > 0 && filters("author", work.authors) },
    {
      label: t("data.series"),
      value: series && (
        <Link to="/series/$name" params={{ name: series }}>
          {seriesNumber === null ? series : t("data.seriesBook", { series, number: seriesNumber })}
        </Link>
      ),
    },
    { label: t("data.year"), value: work.year },
    { label: t("data.language"), value: capitalize(format.language.of(work.language) ?? work.language) },
    { label: t("data.kind"), value: kindText(t, work.kind) },
    { label: t("data.status"), value: statusText(t, work.status) },
    {
      label: t("data.age"),
      value: work.ageRating && (/^\d+$/.test(work.ageRating) ? `+${work.ageRating}` : work.ageRating),
    },
    { label: t("data.genres"), value: work.genres.length > 0 && filters("genre", work.genres) },
    { label: t("data.tags"), value: work.tags.length > 0 && filters("tag", work.tags) },
    {
      label: t("data.length"),
      value: [
        t("work.chapters", { count: work.chapterCount }),
        work.pages > 0 && t("work.pages", { count: work.pages }),
        work.words > 0 && t("data.words", { count: work.words, number: format.number.format(work.words) }),
      ]
        .filter(Boolean)
        .join(", "),
    },
    { label: t("data.added"), value: format.date.format(new Date(work.addedAt)) },
  ];
  const files = isWhole ? work.files : work.files.slice(0, FILES);

  return (
    <div className={styles.halves}>
      <Panel title={t("data.title")}>
        <DataList items={items.flatMap(({ label, value }) => (value ? [{ label, value }] : []))} />
      </Panel>
      <div className={styles.column}>
        {canEdit && <WorkFollowing workId={work.id} />}
        <Panel title={t(work.written ? "data.written" : "data.files")}>
          <p className={styles.muted}>{t(work.written ? "data.writtenText" : "data.filesText")}</p>
          {work.written && canEdit && (
            <span className={styles.bar}>
              <ButtonLink link={<Link to="/write/$workId" params={{ workId: work.id }} />}>
                <PenLine size="1.125rem" aria-hidden />
                {t("actions.write")}
              </ButtonLink>
            </span>
          )}
          {work.folder && <DataList items={[{ label: t("data.folder"), value: work.folder }]} />}
          <ListRows
            rows={files.map((file) => {
              const Icon = icons[fileKind(file.path)];
              return {
                id: file.path,
                icon: <Icon size="1.25rem" aria-hidden />,
                title: file.path,
                detail: t("data.modified", {
                  size: sizeText(file.size, language),
                  date: format.moment.format(new Date(file.modifiedAt)),
                }),
              };
            })}
          />
          {files.length < work.files.length && (
            <div>
              <Button onClick={() => setWhole(true)}>
                {t("data.seeFiles", { count: work.files.length })}
              </Button>
            </div>
          )}
        </Panel>
      </div>
    </div>
  );
}
