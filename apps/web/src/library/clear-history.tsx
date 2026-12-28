import { Button, Dialog, SelectField } from "@app/ui";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { api, refreshActivity, sessions } from "../api.ts";
import { addDays, dayOf } from "../days.ts";
import { useWorkActions } from "./work-actions.tsx";

const ranges = ["clearToday", "clearWeek", "clearMonth", "clearAll"] as const;
const daysBack = { clearToday: 0, clearWeek: 6, clearMonth: 29 };

/** Asks how much of the history to delete, and deletes it. */
export function ClearHistory({ onClose }: { onClose: () => void }) {
  const { t } = useTranslation();
  const { run } = useWorkActions();
  const [range, setRange] = useState<(typeof ranges)[number]>("clearAll");
  const clear = () => {
    onClose();
    if (range === "clearAll") sessions.clear();
    const from = range === "clearAll" ? {} : { from: addDays(dayOf(new Date()), -daysBack[range]) };
    void run(() => api.deleteActivity(from), refreshActivity);
  };
  return (
    <Dialog
      title={t("activity.clear")}
      text={t("activity.clearText")}
      onClose={onClose}
      actions={
        <>
          <Button variant="ghost" onClick={onClose}>
            {t("actions.cancel")}
          </Button>
          <Button variant="danger" onClick={clear}>
            {t("activity.clearConfirm")}
          </Button>
        </>
      }
    >
      <SelectField
        label={t("activity.clearRange")}
        options={ranges.map((value) => ({ value, label: t(`activity.${value}`) }))}
        value={range}
        onChange={setRange}
      />
    </Dialog>
  );
}
