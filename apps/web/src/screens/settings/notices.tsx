import { SettingRow, SwitchRow } from "@app/ui";
import { useTranslation } from "react-i18next";
import { api, usePreferences } from "../../api.ts";
import { hourText } from "../../days.ts";
import { useNotices } from "../../offline/notices.ts";
import { useOnline } from "../../offline/use-offline.ts";
import { SettingsFrame } from "./frame.tsx";
import { ChoiceSetting, SwitchSetting } from "./rows.tsx";

const REMINDERS = Array.from({ length: 18 }, (_, index) => index + 6);
const QUIET = [
  { from: 22, to: 7 },
  { from: 22, to: 8 },
  { from: 23, to: 7 },
  { from: 23, to: 8 },
  { from: 0, to: 8 },
  { from: 0, to: 9 },
];
const NOTHING = "never";

export function NoticeSettings() {
  const { t, i18n } = useTranslation();
  const { preferences, change } = usePreferences();
  const notices = useNotices(api);
  const isOnline = useOnline();
  const { reminderAt = null, quietHours = null, noticesDaily = true, noticesChapters = true } = preferences;
  const hour = (value: number) => hourText(value, i18n.language);
  const { state, failed } = notices;
  const problem = !isOnline
    ? "away"
    : state === null || state === "on" || state === "off"
      ? "hereText"
      : state;
  const isPossible = state !== null && problem === "hereText";
  const chosen = quietHours && `${quietHours.from}-${quietHours.to}`;
  const quiet = [
    ...QUIET,
    // Chosen in another way, for instance in a file that was brought here.
    ...(quietHours && !QUIET.some(({ from, to }) => `${from}-${to}` === chosen) ? [quietHours] : []),
  ];
  return (
    <SettingsFrame page="notices">
      {isPossible ? (
        <SwitchRow
          divided
          label={t("options.notices.here")}
          text={t(failed ? "options.notices.failed" : "options.notices.hereText")}
          checked={state === "on"}
          onChange={(on) => void notices.change(on)}
        />
      ) : (
        <SettingRow label={t("options.notices.here")} text={t(`options.notices.${problem}`)}>
          {null}
        </SettingRow>
      )}
      <SwitchSetting
        usual
        name="noticesChapters"
        label={t("options.notices.chapters")}
        text={t("options.notices.chaptersText")}
      />
      {noticesChapters && (
        <ChoiceSetting
          asList
          label={t("options.notices.often")}
          text={t("options.notices.oftenText")}
          value={noticesDaily ? "daily" : "atOnce"}
          onChange={(value) => change({ noticesDaily: value === "daily" })}
          options={(["daily", "atOnce"] as const).map((value) => ({
            value,
            label: t(`options.notices.${value}`),
          }))}
        />
      )}
      <SwitchSetting
        usual
        name="noticesDownloads"
        label={t("options.notices.downloads")}
        text={t("options.notices.downloadsText")}
      />
      <SwitchSetting
        usual
        name="noticesImports"
        label={t("options.notices.imports")}
        text={t("options.notices.importsText")}
      />
      <ChoiceSetting
        asList
        label={t("options.notices.reminder")}
        text={t("options.notices.reminderText")}
        value={reminderAt === null ? NOTHING : String(reminderAt)}
        onChange={(value) => change({ reminderAt: value === NOTHING ? null : Number(value) })}
        options={[
          { value: NOTHING, label: t("options.notices.reminderOff") },
          ...REMINDERS.map((value) => ({
            value: String(value),
            label: t("options.notices.reminderAt", { hour: hour(value) }),
          })),
        ]}
      />
      <ChoiceSetting
        asList
        label={t("options.notices.quiet")}
        text={t("options.notices.quietText")}
        value={chosen ?? NOTHING}
        onChange={(value) =>
          change({ quietHours: quiet.find(({ from, to }) => `${from}-${to}` === value) ?? null })
        }
        options={[
          { value: NOTHING, label: t("options.notices.quietOff") },
          ...quiet.map(({ from, to }) => ({
            value: `${from}-${to}`,
            label: t("options.notices.quietFrom", { from: hour(from), to: hour(to) }),
          })),
        ]}
      />
    </SettingsFrame>
  );
}
