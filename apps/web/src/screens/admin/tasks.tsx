import type { Task, TaskState } from "@app/api-contract";
import { ChipGroup, IconButton, StatusRows } from "@app/ui";
import { useQuery } from "@tanstack/react-query";
import { CircleAlert, CircleCheck, LoaderCircle, Play } from "lucide-react";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { useAttempt } from "../../account/use-attempt.ts";
import { adminQueries, refreshAdmin } from "../../admin-queries.ts";
import { api, queryClient } from "../../api.ts";
import { taskText } from "../../connectors/admin.ts";
import { AdminFrame } from "./frame.tsx";

const looks = {
  running: { Icon: LoaderCircle, tone: "info" },
  done: { Icon: CircleCheck, tone: "success" },
  failed: { Icon: CircleAlert, tone: "danger" },
} as const;

export function TasksPage() {
  const { t } = useTranslation();
  const { data: tasks } = useQuery(adminQueries.tasks);
  const [filter, setFilter] = useState<TaskState | "all">("all");
  const { attempt, problem, isBusy } = useAttempt();
  const shown = tasks?.filter(({ state }) => filter === "all" || state === filter);
  const run = (task: Task) =>
    attempt(async () => {
      const running = api.admin.runTask(task.kind);
      // It is seen while it is being done.
      void queryClient.invalidateQueries({ queryKey: adminQueries.tasks.queryKey });
      await running.finally(refreshAdmin);
    });
  return (
    <AdminFrame page="tasks" text={t("tasks.text")} problem={problem}>
      <ChipGroup
        hideLabel
        label={t("tasks.filter")}
        value={filter}
        options={(["all", "running", "failed", "done"] as const).map((value) => ({
          value,
          label: t(`tasks.${value}`),
        }))}
        onChange={setFilter}
      />
      {shown?.length === 0 && <p>{tasks?.length === 0 ? t("tasks.notYet") : t("tasks.none")}</p>}
      <TaskRows
        tasks={shown ?? []}
        aside={(task) => (
          <IconButton
            label={t("tasks.run", { task: t(`tasks.${task.kind}`) })}
            disabled={isBusy || task.state === "running"}
            onClick={() => void run(task)}
          >
            <Play size="1.25rem" aria-hidden />
          </IconButton>
        )}
      />
    </AdminFrame>
  );
}

export function TaskRows({
  tasks,
  aside,
}: {
  tasks: readonly Task[];
  aside?: (task: Task) => React.ReactNode;
}) {
  const { t, i18n } = useTranslation();
  return (
    <StatusRows
      rows={tasks.map((task) => {
        const { Icon, tone } = looks[task.state];
        return {
          id: task.kind,
          icon: <Icon size="1.25rem" aria-hidden />,
          tone,
          busy: task.state === "running",
          title: t(`tasks.${task.kind}`),
          detail: taskText(task, i18n.language, t),
          aside: aside?.(task),
        };
      })}
    />
  );
}
