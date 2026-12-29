import { Button, Checkbox, EntryForm, TextField } from "@app/ui";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { api } from "../api.ts";
import { refusalText } from "../i18n.ts";
import { Entry } from "./entry.tsx";
import { startAt } from "./session.ts";

export function LoginScreen({ to = "/" }: { to?: string | undefined }) {
  const { t } = useTranslation();
  const [name, setName] = useState("");
  const [password, setPassword] = useState("");
  const [keep, setKeep] = useState(true);
  const [problem, setProblem] = useState<string>();
  const [isBusy, setBusy] = useState(false);
  const enter = async () => {
    if (isBusy) return;
    setBusy(true);
    setProblem(undefined);
    try {
      await api.signIn({ name, password, keep });
      startAt(to);
    } catch (error) {
      setProblem(refusalText(t, error));
      setBusy(false);
    }
  };
  return (
    <Entry title={t("account.login")} text={window.location.host} help={t("account.forgotten")}>
      <EntryForm problem={problem} onSubmit={() => void enter()}>
        <TextField
          label={t("account.name")}
          autoComplete="username"
          autoCapitalize="none"
          spellCheck={false}
          autoFocus
          value={name}
          onChange={setName}
        />
        <TextField
          type="password"
          label={t("account.password")}
          autoComplete="current-password"
          value={password}
          onChange={setPassword}
        />
        <Checkbox checked={keep} onChange={setKeep}>
          {t("account.keep")}
        </Checkbox>
        <Button variant="primary" size="lg" block type="submit" disabled={isBusy}>
          {t("account.enter")}
        </Button>
      </EntryForm>
    </Entry>
  );
}
