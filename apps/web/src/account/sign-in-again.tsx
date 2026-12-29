import { Button, Checkbox, Dialog, EntryForm, TextField } from "@app/ui";
import { useId, useState } from "react";
import { useTranslation } from "react-i18next";
import { api, queryClient, sendPending } from "../api.ts";
import { refusalText } from "../i18n.ts";
import { expiry, useExpiry } from "./expiry.ts";
import { startAt, useAccount } from "./session.ts";

/** Asks for the password again without closing what is being read or written. */
export function SignInAgain() {
  return useExpiry() ? <Again /> : null;
}

function Again() {
  const { t } = useTranslation();
  const account = useAccount();
  const form = useId();
  const [password, setPassword] = useState("");
  const [keep, setKeep] = useState(true);
  const [problem, setProblem] = useState<string>();
  const [isBusy, setBusy] = useState(false);
  const enter = async () => {
    if (isBusy) return;
    setBusy(true);
    setProblem(undefined);
    try {
      const { id } = await api.signIn({ name: account.name, password, keep });
      if (id !== account.id) return startAt("/");
      expiry.set(false);
      await sendPending().catch(() => {});
      await queryClient.refetchQueries({ predicate: ({ state }) => state.status === "error" });
    } catch (error) {
      setProblem(refusalText(t, error));
    } finally {
      setBusy(false);
    }
  };
  return (
    <Dialog
      title={t("account.expired")}
      text={t("account.expiredText", { name: account.name })}
      // There is nothing to go back to: without it nothing more can be opened or saved.
      onClose={() => {}}
      actions={
        <>
          <Button variant="ghost" onClick={() => startAt("/login")}>
            {t("account.asAnother")}
          </Button>
          <Button variant="primary" type="submit" form={form} disabled={isBusy}>
            {t("account.enter")}
          </Button>
        </>
      }
    >
      <EntryForm id={form} problem={problem} onSubmit={() => void enter()}>
        <input hidden type="text" autoComplete="username" value={account.name} readOnly />
        <TextField
          type="password"
          label={t("account.password")}
          autoComplete="current-password"
          autoFocus
          value={password}
          onChange={setPassword}
        />
        <Checkbox checked={keep} onChange={setKeep}>
          {t("account.keep")}
        </Checkbox>
      </EntryForm>
    </Dialog>
  );
}
