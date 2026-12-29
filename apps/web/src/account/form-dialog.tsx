import { Button, Dialog, EntryForm } from "@app/ui";
import { type ReactNode, useId } from "react";
import { useTranslation } from "react-i18next";
import { useAttempt } from "./use-attempt.ts";

/** Asks for something and does it. It closes when it is done, or says why it could not be. */
export function FormDialog({
  title,
  text,
  action,
  danger = false,
  ready = true,
  onSubmit,
  onClose,
  children,
}: {
  title: string;
  text?: ReactNode;
  action: string;
  danger?: boolean;
  /** What is needed has been filled in. */
  ready?: boolean;
  onSubmit: () => Promise<unknown>;
  onClose: () => void;
  children?: ReactNode;
}) {
  const { t } = useTranslation();
  const form = useId();
  const { attempt, problem, isBusy } = useAttempt();
  const submit = async () => {
    if (ready && (await attempt(onSubmit))) onClose();
  };
  return (
    <Dialog
      title={title}
      text={text}
      onClose={onClose}
      actions={
        <>
          <Button variant="ghost" onClick={onClose}>
            {t("actions.cancel")}
          </Button>
          <Button
            variant={danger ? "danger" : "primary"}
            type="submit"
            form={form}
            disabled={isBusy || !ready}
          >
            {action}
          </Button>
        </>
      }
    >
      <EntryForm id={form} problem={problem} onSubmit={() => void submit()}>
        {children}
      </EntryForm>
    </Dialog>
  );
}
