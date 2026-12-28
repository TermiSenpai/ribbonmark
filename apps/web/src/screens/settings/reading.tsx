import { formatReadingTime } from "@app/i18n";
import { SettingRow, SwitchRow, ThemePicker } from "@app/ui";
import { useTranslation } from "react-i18next";
import { usePreferences } from "../../api.ts";
import { useColorMode } from "../../color-mode.ts";
import { defaults } from "../../reading/settings.ts";
import { sharedSizes, useScopeSettings } from "../../reading/use-reader-settings.ts";
import { SettingsFrame } from "./frame.tsx";
import { ChoiceSetting, SwitchSetting } from "./rows.tsx";

const themes = ["auto", "night", "black", "mist", "sepia", "paper"] as const;

/** Minutes a day. */
const GOALS = [10, 15, 20, 30, 45, 60, 90, 120];

export function ReadingSettings() {
  const { t } = useTranslation();
  const { mode } = useColorMode();
  const { preferences, change } = usePreferences();
  const every = useScopeSettings("all");
  const manga = useScopeSettings("kind:manga");
  const { theme = defaults.theme, font = defaults.font, turning = defaults.turning } = every.settings;
  const { shownWhileReading = "nothing", finishesAt = "end", sizeByDevice = true, dailyGoal } = preferences;
  return (
    <SettingsFrame page="reading">
      <SettingRow below label={t("options.reading.theme")} text={t("options.reading.themeText")}>
        <ThemePicker
          hideLabel
          label={t("options.reading.theme")}
          value={theme}
          onChange={(value) => every.change({ theme: value })}
          options={themes.map((value) => ({
            value,
            label: value === "auto" ? t("options.reading.themeAuto") : t(`settings.${value}`),
            sample: value === "auto" ? (mode === "dark" ? "night" : "paper") : value,
          }))}
        />
      </SettingRow>
      <ChoiceSetting
        asList
        label={t("settings.font")}
        text={t("options.reading.fontText")}
        value={font}
        onChange={(value) => every.change({ font: value })}
        options={[
          { value: "read", label: "Literata" },
          { value: "ui", label: "Archivo" },
          { value: "dyslexia", label: "OpenDyslexic" },
        ]}
      />
      <ChoiceSetting
        label={t("settings.turning")}
        text={t("options.reading.turningText")}
        value={turning}
        onChange={(value) => every.change({ turning: value })}
        options={(["scroll", "pages", "spread"] as const).map((value) => ({
          value,
          label: t(`settings.${value}`),
        }))}
      />
      <ChoiceSetting
        label={t("options.reading.manga")}
        text={t("options.reading.mangaText")}
        value={manga.settings.direction ?? "work"}
        onChange={(value) => manga.change({ direction: value === "work" ? undefined : value })}
        options={[
          { value: "work", label: t("options.reading.mangaWork") },
          { value: "rtl", label: t("settings.japanese") },
          { value: "ltr", label: t("settings.western") },
        ]}
      />
      <ChoiceSetting
        asList
        label={t("options.reading.shown")}
        text={t("options.reading.shownText")}
        value={shownWhileReading}
        onChange={(value) => change({ shownWhileReading: value })}
        options={(["nothing", "place", "time", "both"] as const).map((value) => ({
          value,
          label: t(`options.reading.shownOptions.${value}`),
        }))}
      />
      <ChoiceSetting
        asList
        label={t("options.reading.finished")}
        text={t("options.reading.finishedText")}
        value={finishesAt}
        onChange={(value) => change({ finishesAt: value })}
        options={(["end", "next", "never"] as const).map((value) => ({
          value,
          label: t(`options.reading.finishedOptions.${value}`),
        }))}
      />
      <SwitchSetting
        usual
        name="keepsScreenOn"
        label={t("options.reading.screen")}
        text={t("options.reading.screenText")}
      />
      <SwitchRow
        divided
        label={t("options.reading.sizes")}
        text={t("options.reading.sizesText")}
        checked={sizeByDevice}
        onChange={(value) =>
          change({ sizeByDevice: value, ...(!value && { readerSizes: sharedSizes(preferences) }) })
        }
      />
      <ChoiceSetting
        asList
        label={t("options.reading.goal")}
        text={t("options.reading.goalText")}
        value={`${dailyGoal ?? 0}`}
        onChange={(value) => change({ dailyGoal: Number(value) || null })}
        options={[...new Set([0, ...GOALS, dailyGoal ?? 0])]
          .sort((a, b) => a - b)
          .map((minutes) => ({
            value: `${minutes}`,
            label: minutes === 0 ? t("options.reading.noGoal") : formatReadingTime(minutes, t),
          }))}
      />
      <SwitchSetting
        name="showsStreak"
        label={t("options.reading.streak")}
        text={t("options.reading.streakText")}
      />
    </SettingsFrame>
  );
}
