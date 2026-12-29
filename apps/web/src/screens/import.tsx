import type { ImportDetail } from "@app/api-contract";
import { ButtonLink, EmptyState, ProgressBar } from "@app/ui";
import { useQuery } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { CircleAlert, CircleCheck } from "lucide-react";
import { useEffect } from "react";
import { useTranslation } from "react-i18next";
import { isWorking, queries, refreshCreations, refreshImports } from "../api.ts";
import { doneText, importName, reasonText } from "../connectors/imports.ts";
import { forgetSender } from "../importing/senders.ts";
import type { StepId } from "../importing/steps.ts";
import { forgetReview } from "../importing/use-review.ts";
import { workLink } from "../library/work-items.tsx";
import styles from "./import.module.css";
import { ImportFiles } from "./import-files.tsx";
import { ImportReview } from "./import-review.tsx";
import { Problem, problemCode } from "./problem.tsx";
import screens from "./screens.module.css";

/** Brings files into the library. The server says how far it got, so it can be left and opened again. */
export function ImportScreen({ importId, step }: { importId?: string; step?: StepId | undefined }) {
  return importId ? <OpenImport importId={importId} step={step} /> : <ImportFiles received={[]} />;
}

function OpenImport({ importId, step }: { importId: string; step: StepId | undefined }) {
  const { data, error, refetch } = useQuery(queries.import(importId));
  const state = data?.state;
  useEffect(() => {
    if (state && state !== "receiving") forgetSender(importId);
    if (state !== "done") return;
    forgetReview(importId);
    void refreshCreations();
    void refreshImports();
  }, [state, importId]);
  if (error && !data) return <Problem code={problemCode(error)} onRetry={() => void refetch()} />;
  if (!data) return null;
  if (data.state === "receiving") return <ImportFiles importId={importId} received={data.received} />;
  if (isWorking(data)) return <Working detail={data} />;
  if (data.state === "done") return <Done detail={data} />;
  if (data.state === "failed") return <Failed detail={data} />;
  return <ImportReview key={importId} detail={data} step={step} />;
}

const titles = {
  fetching: "import.fetchingTitle",
  reading: "import.readingTitle",
  saving: "import.savingTitle",
} as const;

function Working({ detail }: { detail: ImportDetail }) {
  const { t } = useTranslation();
  const title = t(titles[detail.state as keyof typeof titles]);
  return (
    <div className={screens.page}>
      <section className={styles.state}>
        <h1>{title}</h1>
        <p>{importName(detail, t)}</p>
        <div className={styles.progress}>
          <ProgressBar value={detail.progress} label={title} />
        </div>
        <p>{t("import.busyText")}</p>
        <ButtonLink link={<Link to="/create" />}>{t("import.toCreate")}</ButtonLink>
      </section>
    </div>
  );
}

function Done({ detail: { works } }: { detail: ImportDetail }) {
  const { t } = useTranslation();
  const [first] = works;
  const isOne = first && works.length === 1;
  const { data: work } = useQuery({ ...queries.work(first?.id ?? ""), enabled: Boolean(isOne) });
  const next = first?.firstAdded ?? work?.next?.id;
  return (
    <div className={screens.page}>
      <section className={styles.state}>
        <CircleCheck className={styles.success} size="2.5rem" aria-hidden />
        <h1 role="status">{isOne ? doneText(first, t) : t("import.doneMany")}</h1>
        {isOne ? (
          !first.firstAdded && <p>{t("work.chapters", { count: first.chapters })}</p>
        ) : (
          <ul>
            {works.map((item) => (
              <li key={item.id}>
                <Link to="/works/$workId" params={{ workId: item.id }}>
                  {item.title}
                </Link>
                , {t("work.chapters", { count: item.chapters })}
              </li>
            ))}
          </ul>
        )}
        <div className={styles.actions}>
          {isOne && next && (
            <ButtonLink variant="primary" link={<Link to="/read/$chapterId" params={{ chapterId: next }} />}>
              {t("import.readWork")}
            </ButtonLink>
          )}
          {isOne ? (
            <ButtonLink link={workLink(first)}>{t("import.see")}</ButtonLink>
          ) : (
            <ButtonLink variant="primary" link={<Link to="/library" search={{ sort: "added" }} />}>
              {t("import.toLibrary")}
            </ButtonLink>
          )}
          <ButtonLink variant="ghost" link={<Link to="/create/import" />}>
            {t("import.importAnother")}
          </ButtonLink>
        </div>
      </section>
    </div>
  );
}

function Failed({ detail }: { detail: ImportDetail }) {
  const { t } = useTranslation();
  return (
    <EmptyState
      icon={<CircleAlert size="2.5rem" aria-hidden />}
      title={t("import.failedTitle")}
      text={`${importName(detail, t)}. ${reasonText(detail.error, t)}`}
      action={
        <ButtonLink variant="primary" link={<Link to="/create/import" />}>
          {t("import.importAnother")}
        </ButtonLink>
      }
    />
  );
}
