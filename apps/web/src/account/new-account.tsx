import { MIN_PASSWORD } from "@app/api-contract";
import { Button, EntryForm, SetupActions, TextField } from "@app/ui";
import { type ReactNode, useState } from "react";
import { useTranslation } from "react-i18next";
import { refusalText } from "../i18n.ts";

type Chosen = { name: string; password: string };

/** A name and a password to come in with, or only the password for somebody that already has a name. */
export function NewAccountForm({
  person,
  action,
  back,
  children,
  onSubmit,
}: {
  person?: string | null;
  action: string;
  /** What takes back to the step before, if there is one. */
  back?: ReactNode;
  /** Other things that are asked for. */
  children?: ReactNode;
  onSubmit: (chosen: Chosen) => Promise<unknown>;
}) {
  const { t } = useTranslation();
  const [name, setName] = useState(person ?? "");
  const [password, setPassword] = useState("");
  const [repeated, setRepeated] = useState("");
  const [wasSent, setSent] = useState(false);
  const [problem, setProblem] = useState<string>();
  const [isBusy, setBusy] = useState(false);
  const isShort = password.length < MIN_PASSWORD;
  const isDifferent = password !== repeated;
  const create = async () => {
    setSent(true);
    setProblem(undefined);
    if (isBusy || !name.trim() || isShort || isDifferent) return;
    setBusy(true);
    try {
      await onSubmit({ name: name.trim(), password });
    } catch (error) {
      setProblem(refusalText(t, error));
    } finally {
      setBusy(false);
    }
  };
  const send = (
    <Button variant="primary" size="lg" block={!back} type="submit" disabled={isBusy}>
      {action}
    </Button>
  );
  return (
    <EntryForm problem={problem} onSubmit={() => void create()}>
      <TextField
        label={t("account.name")}
        autoComplete="username"
        autoCapitalize="none"
        spellCheck={false}
        maxLength={60}
        readOnly={Boolean(person)}
        autoFocus={!person}
        value={name}
        error={wasSent && !name.trim() ? t("account.needsName") : undefined}
        onChange={setName}
      />
      <TextField
        type="password"
        label={t("account.password")}
        autoComplete="new-password"
        maxLength={200}
        hint={t("account.passwordHint", { count: MIN_PASSWORD })}
        value={password}
        error={wasSent && isShort ? t("account.passwordHint", { count: MIN_PASSWORD }) : undefined}
        onChange={setPassword}
      />
      <TextField
        type="password"
        label={t("account.repeat")}
        autoComplete="new-password"
        maxLength={200}
        value={repeated}
        error={wasSent && isDifferent ? t("account.different") : undefined}
        onChange={setRepeated}
      />
      {children}
      {back ? <SetupActions back={back}>{send}</SetupActions> : send}
    </EntryForm>
  );
}
