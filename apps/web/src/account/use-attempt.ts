import { useState } from "react";
import { useTranslation } from "react-i18next";
import { refusalText } from "../i18n.ts";

/** Does one thing at a time, and keeps why it could not be done. */
export function useAttempt() {
  const { t } = useTranslation();
  const [problem, setProblem] = useState<string>();
  const [isBusy, setBusy] = useState(false);
  const attempt = async (action: () => Promise<unknown>): Promise<boolean> => {
    if (isBusy) return false;
    setBusy(true);
    setProblem(undefined);
    try {
      await action();
      return true;
    } catch (error) {
      setProblem(refusalText(t, error));
      return false;
    } finally {
      setBusy(false);
    }
  };
  return { attempt, problem, isBusy, forget: () => setProblem(undefined) };
}
