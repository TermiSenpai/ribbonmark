import { formatReadingTime } from "@app/i18n";
import { iconButtonClass, iconLink, Menu, WorkRows } from "@app/ui";
import { useQuery } from "@tanstack/react-query";
import { Ellipsis, Play, Trash2 } from "lucide-react";
import { useTranslation } from "react-i18next";
import { queries } from "../api.ts";
import { chaptersText, dayTitle, type HistoryDay } from "../connectors/activity.ts";
import { coverOf } from "../connectors/library.ts";
import { dayOf } from "../days.ts";
import { chapterLink, workLink } from "../library/work-items.tsx";

/** What was read of each work. With `showsDay`, for when the days are not above it. */
export function HistoryRows({
  days,
  showsDay = false,
  onRemove,
}: {
  days: HistoryDay[];
  showsDay?: boolean;
  onRemove?: (day: string, workId: string) => void;
}) {
  const { t, i18n } = useTranslation();
  const { data: works } = useQuery(queries.works);
  const today = dayOf(new Date());
  const hour = new Intl.DateTimeFormat(i18n.language, { hour: "numeric", minute: "2-digit" });
  return (
    <WorkRows
      items={days.flatMap(({ day, items }) =>
        items.map((item) => {
          const at = hour.format(new Date(item.at));
          const when = showsDay
            ? t("activity.dayTime", { day: dayTitle(day, today, i18n.language, t), time: at })
            : at;
          const meta = [chaptersText(item, i18n.language, t), formatReadingTime(item.seconds / 60, t)]
            .filter(Boolean)
            .join(", ");
          return {
            id: `${day}/${item.workId}`,
            title: item.workTitle,
            meta,
            cover: coverOf({
              title: item.workTitle,
              authors: item.workAuthors,
              coverAssetId: item.coverAssetId,
              ageRating: works?.find(({ id }) => id === item.workId)?.ageRating ?? null,
            }),
            ...(item.available && { link: workLink({ id: item.workId }) }),
            note: { content: when, short: `${meta}. ${when}` },
            aside: (
              <>
                {item.available &&
                  iconLink(
                    chapterLink(item.chapterId),
                    t("activity.keepReading", { title: item.workTitle }),
                    <Play size="1.25rem" aria-hidden />,
                  )}
                {onRemove && (
                  <Menu
                    label={t("activity.options", { title: item.workTitle })}
                    className={iconButtonClass()}
                    items={[
                      {
                        id: "remove",
                        label: t("activity.removeItem"),
                        icon: <Trash2 size="1.125rem" aria-hidden />,
                        onSelect: () => onRemove(day, item.workId),
                      },
                    ]}
                  >
                    <Ellipsis size="1.25rem" aria-hidden />
                  </Menu>
                )}
              </>
            ),
          };
        }),
      )}
    />
  );
}
