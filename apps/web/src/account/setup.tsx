import { FIRST_LIBRARY } from "@app/api-contract";
import { Button, EntryForm, OptionCards, SelectField, SetupPage, Steps, TextField } from "@app/ui";
import { useQuery } from "@tanstack/react-query";
import { FileUp, FolderSync } from "lucide-react";
import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { adminQueries } from "../admin-queries.ts";
import { api, queries } from "../api.ts";
import { hourOptions } from "../connectors/admin.ts";
import { refusalText } from "../i18n.ts";
import { LanguageChoice } from "./language-choice.tsx";
import { NewAccountForm } from "./new-account.tsx";
import { startAt } from "./session.ts";

const steps = ["account", "library", "backups"] as const;
type Step = (typeof steps)[number];

/** What is needed the first time that the app is opened: an account and somewhere to put the works. */
export function SetupScreen() {
  const { data: session } = useQuery(queries.session);
  const [step, setStep] = useState<Step>("library");
  if (!session) return null;
  if (session.state === "setup") return <AccountStep needsCode={session.needsCode} />;
  return step === "backups" ? <BackupsStep /> : <LibraryStep onDone={() => setStep("backups")} />;
}

function Progress({ current }: { current: Step }) {
  const { t } = useTranslation();
  return (
    <Steps
      label={t("setup.steps")}
      steps={steps.map((id) => ({ id, label: t(`setup.${id}`) }))}
      current={current}
    />
  );
}

function AccountStep({ needsCode }: { needsCode: boolean }) {
  const { t } = useTranslation();
  const [code, setCode] = useState("");
  return (
    <SetupPage
      steps={<Progress current="account" />}
      title={t("setup.accountTitle")}
      text={t("setup.accountText")}
      choice={<LanguageChoice />}
    >
      <NewAccountForm
        action={t("setup.next")}
        onSubmit={async (chosen) => {
          await api.setUp({ ...chosen, ...(needsCode && { code }) });
          startAt("/setup");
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

function LibraryStep({ onDone }: { onDone: () => void }) {
  const { t } = useTranslation();
  const { data: overview } = useQuery(adminQueries.overview);
  const [name, setName] = useState(t("admin.yourLibrary"));
  const [way, setWay] = useState<"folder" | "empty">("folder");
  const [path, setPath] = useState("");
  const [problem, setProblem] = useState<string>();
  const [isBusy, setBusy] = useState(false);
  // Whoever was already using the app without accounts has nothing more to do here.
  const isInUse = overview !== undefined && overview.works > 0 && !isBusy;
  useEffect(() => {
    if (isInUse) startAt("/");
  }, [isInUse]);
  if (!overview || isInUse) return null;

  const create = async () => {
    if (isBusy) return;
    setBusy(true);
    setProblem(undefined);
    try {
      const chosen = name.trim();
      // With the usual name it stays without one, and is called in the language of each person.
      if (chosen && chosen !== t("admin.yourLibrary")) await api.admin.renameLibrary(FIRST_LIBRARY, chosen);
      if (way === "folder") await api.linkFolder(path.trim(), FIRST_LIBRARY);
      onDone();
    } catch (error) {
      setProblem(refusalText(t, error));
      setBusy(false);
    }
  };
  return (
    <SetupPage
      steps={<Progress current="library" />}
      title={t("setup.libraryTitle")}
      text={t("setup.libraryText")}
    >
      <EntryForm problem={problem} onSubmit={() => void create()}>
        <TextField label={t("setup.libraryName")} maxLength={100} value={name} onChange={setName} />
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
        {way === "folder" && (
          <TextField
            label={t("setup.path")}
            hint={t("setup.pathHint")}
            autoComplete="off"
            autoCapitalize="none"
            spellCheck={false}
            value={path}
            onChange={setPath}
          />
        )}
        <Button
          variant="primary"
          size="lg"
          block
          type="submit"
          disabled={isBusy || (way === "folder" && !path.trim())}
        >
          {t("setup.createLibrary")}
        </Button>
      </EntryForm>
    </SetupPage>
  );
}

function BackupsStep() {
  const { t, i18n } = useTranslation();
  const { data: settings } = useQuery(adminQueries.settings);
  const [hour, setHour] = useState<string>();
  const [problem, setProblem] = useState<string>();
  if (!settings) return null;
  const finish = async () => {
    try {
      if (hour !== undefined) await api.admin.saveSettings({ backupHour: Number(hour) });
      startAt("/");
    } catch (error) {
      setProblem(refusalText(t, error));
    }
  };
  return (
    <SetupPage
      steps={<Progress current="backups" />}
      title={t("setup.backupsTitle")}
      text={t("setup.backupsText")}
    >
      <EntryForm problem={problem} onSubmit={() => void finish()}>
        <SelectField
          label={t("backups.hour")}
          options={hourOptions(i18n.language, t)}
          value={hour ?? String(settings.backupHour)}
          onChange={setHour}
        />
        <Button variant="primary" size="lg" block type="submit">
          {t("setup.finish")}
        </Button>
      </EntryForm>
    </SetupPage>
  );
}
