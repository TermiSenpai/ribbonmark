import { type EventLevel, eventsUrl } from "@app/api-contract";
import { ButtonLink, ChipGroup, EventRows, Panel } from "@app/ui";
import { useQuery } from "@tanstack/react-query";
import { Download } from "lucide-react";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { adminQueries } from "../../admin-queries.ts";
import { APP_NAME } from "../../app-config.ts";
import { eventDays, eventText } from "../../connectors/admin.ts";
import { AdminFrame } from "./frame.tsx";

const tones = { info: "neutral", warning: "warning", error: "danger" } as const;
const levels = { all: null, warnings: "warning", errors: "error" } as const satisfies Record<
  string,
  EventLevel | null
>;

export function LogPage() {
  const { t, i18n } = useTranslation();
  const { data: events } = useQuery(adminQueries.events);
  const [filter, setFilter] = useState<keyof typeof levels>("all");
  const level = levels[filter];
  const shown = events?.filter((event) => level === null || event.level === level);
  const hour = new Intl.DateTimeFormat(i18n.language, { hour: "2-digit", minute: "2-digit" });
  const whole = new Intl.DateTimeFormat(i18n.language, { dateStyle: "long", timeStyle: "medium" });
  return (
    <AdminFrame
      page="log"
      text={t("log.text")}
      actions={
        <ButtonLink iconOnPhone link={<a href={eventsUrl} download={`${APP_NAME.toLowerCase()}.log`} />}>
          <Download size="1.125rem" aria-hidden />
          <span>{t("log.download")}</span>
        </ButtonLink>
      }
    >
      <ChipGroup
        hideLabel
        label={t("log.filter")}
        value={filter}
        options={(["all", "warnings", "errors"] as const).map((value) => ({
          value,
          label: t(`log.${value}`),
        }))}
        onChange={setFilter}
      />
      {shown?.length === 0 && <p>{t("log.none")}</p>}
      {eventDays(shown ?? [], i18n.language, t).map((day) => (
        <Panel key={day.day} title={day.title}>
          <EventRows
            rows={day.events.map((event) => {
              const at = new Date(event.at);
              return {
                id: String(event.id),
                time: { short: hour.format(at), whole: whole.format(at), value: event.at },
                level: { label: t(`log.level.${event.level}`), tone: tones[event.level] },
                text: eventText(event, i18n.language, t),
              };
            })}
          />
        </Panel>
      ))}
    </AdminFrame>
  );
}
