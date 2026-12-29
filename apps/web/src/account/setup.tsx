import {
  Button,
  EntryForm,
  OptionCards,
  SelectField,
  SetupActions,
  SetupPage,
  StatusRows,
  Steps,
  TextField,
} from "@app/ui";
import { useQuery } from "@tanstack/react-query";
import { useNavigate } from "@tanstack/react-router";
import { Archive, FileUp, FolderSync, Library, MonitorSmartphone, UserRound } from "lucide-react";
import { type ReactNode, useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { adminQueries } from "../admin-queries.ts";
import { api, queries, queryClient } from "../api.ts";
import { APP_NAME } from "../app-config.ts";
import { hourOptions } from "../connectors/admin.ts";
import { asked, type FirstStep, stepBefore, stepFor } from "./first-steps.ts";
import { FolderField } from "./folder-field.tsx";
import { HomeNetwork } from "./home-network.tsx";
import { LanguageChoice } from "./language-choice.tsx";
import { NewAccountForm } from "./new-account.tsx";
import { startAt, useAccount } from "./session.ts";
import { useAttempt } from "./use-attempt.ts";

type StepProps = { back: ReactNode; onNext: () => void };

/** What is needed the first time that the app is opened, one thing at a time. */
export function SetupScreen({ step: wanted }: { step: string | undefined }) {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const { data: session } = useQuery(queries.session);
  const step = session && stepFor(session.state, wanted);
  // It is only for the first time. Whoever comes back later has the app.
  useEffect(() => {
    if (step === null) startAt("/");
  }, [step]);
  if (!session || !step) return null;

  const go = (next: FirstStep) => void navigate({ to: "/setup", search: { step: next } });
  const before = stepBefore(step);
  const back = before && (
    <Button variant="ghost" size="lg" onClick={() => go(before)}>
      {t("setup.back")}
    </Button>
  );
  switch (step) {
    case "welcome":
      return <Welcome onNext={() => go("account")} />;
    case "account":
      return <AccountStep back={back} needsCode={session.state === "setup" && session.needsCode} />;
    case "works":
      return <WorksStep back={back} onNext={() => go("devices")} />;
    case "devices":
      return <DevicesStep back={back} onNext={() => go("backups")} />;
    case "backups":
      return <BackupsStep back={back} onNext={() => go("ready")} />;
    case "ready":
      return <Ready back={back} />;
  }
}

const icons = {
  account: <UserRound size="1.5rem" aria-hidden />,
  works: <Library size="1.5rem" aria-hidden />,
  devices: <MonitorSmartphone size="1.5rem" aria-hidden />,
  backups: <Archive size="1.5rem" aria-hidden />,
};

function Progress({ current }: { current: (typeof asked)[number] }) {
  const { t } = useTranslation();
  return (
    <Steps
      label={t("setup.steps")}
      steps={asked.map((id) => ({ id, label: t(`setup.${id}`) }))}
      current={current}
    />
  );
}

function Welcome({ onNext }: { onNext: () => void }) {
  const { t } = useTranslation();
  return (
    <SetupPage
      key="welcome"
      logo={<img src="/favicon.svg" alt="" />}
      title={t("setup.welcomeTitle", { app: APP_NAME })}
      text={t("setup.welcomeText")}
    >
      <StatusRows
        rows={asked.map((id) => ({
          id,
          icon: icons[id],
          tone: "neutral",
          title: t(`setup.${id}`),
          detail: t(`setup.${id}About`),
        }))}
      />
      <LanguageChoice isLabelled />
      <SetupActions>
        <Button variant="primary" size="lg" onClick={onNext}>
          {t("setup.begin")}
        </Button>
      </SetupActions>
    </SetupPage>
  );
}

function AccountStep({ back, needsCode }: { back: ReactNode; needsCode: boolean }) {
  const { t } = useTranslation();
  const [code, setCode] = useState("");
  return (
    <SetupPage
      key="account"
      steps={<Progress current="account" />}
      title={t("setup.accountTitle")}
      text={t("setup.accountText")}
    >
      <NewAccountForm
        action={t("setup.createAccount")}
        back={back}
        onSubmit={async (chosen) => {
          await api.setUp({ ...chosen, ...(needsCode && { code }) });
          startAt("/setup?step=works");
        }}
      >
        {needsCode && (
          <TextField
            label={t("setup.code")}
            hint={t("setup.codeHint")}
            autoComplete="one-time-code"
            autoCapitalize="characters"
            spellCheck={false}
            value={code}
            onChange={setCode}
          />
        )}
      </NewAccountForm>
    </SetupPage>
  );
}

function WorksStep({ back, onNext }: StepProps) {
  const { t } = useTranslation();
  const { data: overview } = useQuery(adminQueries.overview);
  const [way, setWay] = useState<"folder" | "empty">("folder");
  const [path, setPath] = useState("");
  const { attempt, problem, isBusy } = useAttempt();
  if (!overview) return null;

  const steps = <Progress current="works" />;
  // Whoever was already using the app without accounts, or comes back to this step.
  if (overview.works > 0 && !isBusy) {
    return (
      <SetupPage key="works" steps={steps} title={t("setup.haveTitle")} text={t("setup.haveText")}>
        <StatusRows
          rows={[
            {
              id: "works",
              icon: icons.works,
              tone: "neutral",
              title: t("library.works", { count: overview.works }),
              detail: t("setup.inLibrary"),
            },
          ]}
        />
        <SetupActions back={back}>
          <Button variant="primary" size="lg" onClick={onNext}>
            {t("setup.next")}
          </Button>
        </SetupActions>
      </SetupPage>
    );
  }
  const add = async () => {
    await attempt(async () => {
      if (way === "folder") await api.linkFolder(path.trim());
      onNext();
      await queryClient.invalidateQueries({ queryKey: adminQueries.overview.queryKey });
    });
  };
  return (
    <SetupPage key="works" steps={steps} title={t("setup.worksTitle")} text={t("setup.worksText")}>
      <EntryForm problem={problem} onSubmit={() => void add()}>
        <OptionCards
          label={t("setup.start")}
          items={[
            {
              id: "folder",
              icon: <FolderSync aria-hidden />,
              title: t("setup.folder"),
              text: t("setup.folderText"),
              selected: way === "folder",
              onSelect: () => setWay("folder"),
            },
            {
              id: "empty",
              icon: <FileUp aria-hidden />,
              title: t("setup.empty"),
              text: t("setup.emptyText"),
              selected: way === "empty",
              onSelect: () => setWay("empty"),
            },
          ]}
        />
        {way === "folder" && <FolderField value={path} onChange={setPath} />}
        <SetupActions back={back}>
          <Button
            variant="primary"
            size="lg"
            type="submit"
            disabled={isBusy || (way === "folder" && !path.trim())}
          >
            {t("setup.next")}
          </Button>
        </SetupActions>
      </EntryForm>
    </SetupPage>
  );
}

function DevicesStep({ back, onNext }: StepProps) {
  const { t } = useTranslation();
  const { problem, ...attempts } = useAttempt();
  return (
    <SetupPage
      key="devices"
      steps={<Progress current="devices" />}
      title={t("setup.devicesTitle")}
      text={t("setup.devicesText")}
    >
      <EntryForm problem={problem} onSubmit={onNext}>
        <HomeNetwork {...attempts} />
        <SetupActions back={back}>
          <Button variant="primary" size="lg" type="submit" disabled={attempts.isBusy}>
            {t("setup.next")}
          </Button>
        </SetupActions>
      </EntryForm>
    </SetupPage>
  );
}

function BackupsStep({ back, onNext }: StepProps) {
  const { t, i18n } = useTranslation();
  const { data: settings } = useQuery(adminQueries.settings);
  const [hour, setHour] = useState<string>();
  const { attempt, problem, isBusy } = useAttempt();
  if (!settings) return null;
  const save = async () => {
    const isDone =
      hour === undefined ||
      (await attempt(async () => {
        await api.admin.saveSettings({ backupHour: Number(hour) });
        await queryClient.invalidateQueries({ queryKey: adminQueries.settings.queryKey });
      }));
    if (isDone) onNext();
  };
  return (
    <SetupPage
      key="backups"
      steps={<Progress current="backups" />}
      title={t("setup.backupsTitle")}
      text={t("setup.backupsText")}
    >
      <EntryForm problem={problem} onSubmit={() => void save()}>
        <SelectField
          label={t("backups.hour")}
          options={hourOptions(i18n.language, t)}
          value={hour ?? String(settings.backupHour)}
          onChange={setHour}
        />
        <SetupActions back={back}>
          <Button variant="primary" size="lg" type="submit" disabled={isBusy}>
            {t("setup.next")}
          </Button>
        </SetupActions>
      </EntryForm>
    </SetupPage>
  );
}

/** How everything was left. */
function Ready({ back }: { back: ReactNode }) {
  const { t, i18n } = useTranslation();
  const { name } = useAccount();
  const { data: overview } = useQuery(adminQueries.overview);
  const { data: network } = useQuery(adminQueries.network);
  const { data: settings } = useQuery(adminQueries.settings);
  if (!overview || !network || !settings) return null;
  const address = network.open ? network.addresses[0] : undefined;
  const hour = hourOptions(i18n.language, t)[settings.backupHour]?.label;
  const isEmpty = overview.works === 0;
  const row = (id: keyof typeof icons, title: string, detail: string) =>
    ({ id, icon: icons[id], tone: "neutral", title, detail }) as const;
  return (
    <SetupPage key="ready" title={t("setup.readyTitle", { name })} text={t("setup.readyText")}>
      <StatusRows
        rows={[
          row("account", name, t("setup.yourName")),
          isEmpty
            ? row("works", t("setup.noWorks"), t("setup.emptyText"))
            : row("works", t("library.works", { count: overview.works }), t("setup.inLibrary")),
          address
            ? row("devices", address, t("setup.yourAddress"))
            : row("devices", t(network.open ? "setup.open" : "setup.onlyHere"), t("setup.changeDevices")),
          row("backups", t("setup.daily"), hour ?? ""),
        ]}
      />
      <SetupActions back={back}>
        <Button variant="primary" size="lg" onClick={() => startAt(isEmpty ? "/create" : "/")}>
          {t(isEmpty ? "setup.addFirst" : "setup.finish")}
        </Button>
      </SetupActions>
    </SetupPage>
  );
}
