import { useTranslation } from "react-i18next";
import { usePreferences } from "../../api.ts";
import { useColorMode } from "../../color-mode.ts";
import { languageChoices } from "../../language.ts";
import { SettingsFrame } from "./frame.tsx";
import { ChoiceSetting, SwitchSetting } from "./rows.tsx";

export function AppearanceSettings() {
  const { t, i18n } = useTranslation();
  const { preferences, change } = usePreferences();
  const { systemMode } = useColorMode();
  const { colorMode = "auto", coverSize = "medium", startsAt = "home" } = preferences;
  return (
    <SettingsFrame page="appearance">
      <ChoiceSetting
        label={t("options.appearance.mode")}
        text={t(systemMode === "dark" ? "options.appearance.modeDarkNow" : "options.appearance.modeLightNow")}
        value={colorMode}
        onChange={(value) => change({ colorMode: value })}
        options={(["dark", "light", "auto"] as const).map((value) => ({
          value,
          label: t(`options.appearance.modes.${value}`),
        }))}
      />
      <ChoiceSetting
        asList
        label={t("options.appearance.language")}
        text={t("options.appearance.languageText")}
        value={i18n.language}
        onChange={(language) => change({ language })}
        options={languageChoices()}
      />
      <ChoiceSetting
        label={t("options.appearance.covers")}
        text={t("options.appearance.coversText")}
        value={coverSize}
        onChange={(value) => change({ coverSize: value })}
        options={(["small", "medium", "large"] as const).map((value) => ({
          value,
          label: t(`options.appearance.sizes.${value}`),
        }))}
      />
      <ChoiceSetting
        asList
        label={t("options.appearance.start")}
        text={t("options.appearance.startText")}
        value={startsAt}
        onChange={(value) => change({ startsAt: value })}
        options={(["home", "library", "reading"] as const).map((value) => ({
          value,
          label: t(`options.appearance.starts.${value}`),
        }))}
      />
      <SwitchSetting
        usual
        name="showsCarousel"
        label={t("options.appearance.carousel")}
        text={t("options.appearance.carouselText")}
      />
      {preferences.showsCarousel !== false && (
        <SwitchSetting
          name="turnsCarousel"
          label={t("options.appearance.carouselTurns")}
          text={t("options.appearance.carouselTurnsText")}
        />
      )}
      <SwitchSetting
        name="lessMotion"
        label={t("options.appearance.motion")}
        text={t("options.appearance.motionText")}
      />
      <SwitchSetting
        usual
        name="hidesSensitiveCovers"
        label={t("options.appearance.sensitive")}
        text={t("options.appearance.sensitiveText")}
      />
    </SettingsFrame>
  );
}
