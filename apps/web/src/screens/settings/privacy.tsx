import type { PersonalDataResult } from "@app/api-contract";
import { Button, Dialog, Notice, SettingRow, SwitchRow, TextField } from "@app/ui";
import { useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { FormDialog } from "../../account/form-dialog.tsx";
import { startAt } from "../../account/session.ts";
import { api, forgetAccount, personalStorage, queryClient, sendPending, usePreferences } from "../../api.ts";
import { APP_NAME } from "../../app-config.ts";
import { download } from "../../connectors/notes-export.ts";
import { dayOf } from "../../days.ts";
import { ClearHistory } from "../../library/clear-history.tsx";
import { isLookupAddress } from "../../reading/lookup.ts";
import { SettingsFrame } from "./frame.tsx";
import { SwitchSetting } from "./rows.tsx";

type Problem = { of: "download" | "import"; text: string };

export function PrivacySettings() {
  const { t } = useTranslation();
  const { preferences, change } = usePreferences();
  const [isClearing, setClearing] = useState(false);
  const [isRemoving, setRemoving] = useState(false);
  const [isBusy, setBusy] = useState(false);
  const [problem, setProblem] = useState<Problem | null>(null);
  const [result, setResult] = useState<PersonalDataResult | null>(null);
  const file = useRef<HTMLInputElement>(null);
  const { looksUp = false, defineUrl, translateUrl } = preferences;

  const attempt = async (of: Problem["of"], text: string, action: () => Promise<void>) => {
    setBusy(true);
    setProblem(null);
    try {
      // What was read or written without connection is also part of it.
      await sendPending();
      await action();
    } catch {
      setProblem({ of, text });
    } finally {
      setBusy(false);
    }
  };
  const save = () =>
    attempt("download", t("options.privacy.downloadFailed"), async () => {
      const data = await api.exportPersonalData();
      const name = `${APP_NAME.toLowerCase()}-${t("options.privacy.fileName")}-${dayOf(new Date())}.json`;
      download(name, "application/json", JSON.stringify(data, null, 2));
    });
  const bring = (chosen: File) =>
    attempt("import", t("options.privacy.importFailed"), async () => {
      const brought = await api.importPersonalData(JSON.parse(await chosen.text()));
      await queryClient.invalidateQueries();
      setResult(brought);
    });
  const problemOf = (of: Problem["of"]) => (problem?.of === of ? problem.text : undefined);

  return (
    <SettingsFrame page="privacy">
      <Notice>{t("options.privacy.who")}</Notice>
      <SwitchSetting
        usual
        name="keepsHistory"
        label={t("options.privacy.history")}
        text={t("options.privacy.historyText")}
      />
      <SettingRow label={t("activity.clear")} text={t("activity.clearText")}>
        <Button onClick={() => setClearing(true)}>{t("options.privacy.clear")}</Button>
      </SettingRow>
      <SwitchRow
        divided
        label={t("options.privacy.lookup")}
        text={t("options.privacy.lookupText")}
        checked={looksUp}
        onChange={(value) =>
          change({
            looksUp: value,
            ...(value && {
              defineUrl: defineUrl ?? t("options.privacy.defineUsual"),
              translateUrl: translateUrl ?? t("options.privacy.translateUsual"),
            }),
          })
        }
      />
      {looksUp && (
        <SettingRow below label={t("options.privacy.services")} text={t("options.privacy.servicesText")}>
          <AddressField
            label={t("options.privacy.define")}
            value={defineUrl ?? ""}
            onChange={(value) => change({ defineUrl: value })}
          />
          <AddressField
            label={t("options.privacy.translate")}
            value={translateUrl ?? ""}
            onChange={(value) => change({ translateUrl: value })}
          />
        </SettingRow>
      )}
      <SettingRow
        label={t("options.privacy.download")}
        text={t("options.privacy.downloadText")}
        problem={problemOf("download")}
      >
        <Button disabled={isBusy} onClick={() => void save()}>
          {t("options.privacy.downloadAction")}
        </Button>
      </SettingRow>
      <SettingRow
        label={t("options.privacy.import")}
        text={t("options.privacy.importText")}
        problem={problemOf("import")}
      >
        <Button disabled={isBusy} onClick={() => file.current?.click()}>
          {t("options.privacy.importAction")}
        </Button>
        <input
          ref={file}
          hidden
          type="file"
          accept=".json,application/json"
          onChange={({ target }) => {
            const chosen = target.files?.[0];
            // The same file can be chosen again.
            target.value = "";
            if (chosen) void bring(chosen);
          }}
        />
      </SettingRow>
      <SettingRow label={t("options.privacy.remove")} text={t("options.privacy.removeText")}>
        <Button variant="danger" onClick={() => setRemoving(true)}>
          {t("options.privacy.removeAction")}
        </Button>
      </SettingRow>
      {isRemoving && <RemoveAccount onClose={() => setRemoving(false)} />}
      {isClearing && <ClearHistory onClose={() => setClearing(false)} />}
      {result && (
        <Dialog
          title={t("options.privacy.imported")}
          text={t("options.privacy.importedText", { count: result.works })}
          onClose={() => setResult(null)}
          actions={
            <Button variant="primary" onClick={() => setResult(null)}>
              {t("options.privacy.close")}
            </Button>
          }
        >
          {result.missing.length > 0 && (
            <>
              <p>{t("options.privacy.missing")}</p>
              <ul>
                {result.missing.map((title, index) => (
                  <li key={index}>{title}</li>
                ))}
              </ul>
            </>
          )}
        </Dialog>
      )}
    </SettingsFrame>
  );
}

/** The password is asked for because it cannot be undone, and the device may be in other hands. */
function RemoveAccount({ onClose }: { onClose: () => void }) {
  const { t } = useTranslation();
  const [password, setPassword] = useState("");
  return (
    <FormDialog
      danger
      title={t("options.privacy.removeTitle")}
      text={t("options.privacy.removeDetail")}
      action={t("options.privacy.remove")}
      ready={password !== ""}
      onSubmit={async () => {
        await api.deleteAccount(password);
        personalStorage.clear();
        forgetAccount();
        startAt("/login");
      }}
      onClose={onClose}
    >
      <TextField
        type="password"
        label={t("account.password")}
        autoComplete="current-password"
        maxLength={200}
        autoFocus
        value={password}
        onChange={setPassword}
      />
    </FormDialog>
  );
}

/** It is kept when it is left, once it is an address that can be used. Empty, there is no such button. */
function AddressField({
  label,
  value,
  onChange,
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
}) {
  const { t } = useTranslation();
  const [text, setText] = useState(value);
  const [isWrong, setWrong] = useState(false);
  const check = () => {
    const address = text.trim();
    const isRight = address === "" || isLookupAddress(address);
    setWrong(!isRight);
    if (isRight && address !== value) onChange(address);
  };
  return (
    <TextField
      type="url"
      label={label}
      value={text}
      error={isWrong ? t("options.privacy.wrongAddress") : undefined}
      onChange={setText}
      onBlur={check}
    />
  );
}
