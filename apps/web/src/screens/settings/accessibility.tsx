import { useTranslation } from "react-i18next";
import { usePreferences } from "../../api.ts";
import { useMedia } from "../../library/use-media.ts";
import { SettingsFrame } from "./frame.tsx";
import { ChoiceSetting, SwitchSetting } from "./rows.tsx";

const SIZES = [100, 110, 125, 150];

export function AccessibilitySettings() {
  const { t } = useTranslation();
  const { preferences, change } = usePreferences();
  const wantsContrast = useMedia("(prefers-contrast: more)");
  return (
    <SettingsFrame page="accessibility">
      <ChoiceSetting
        label={t("options.accessibility.size")}
        text={t("options.accessibility.sizeText")}
        value={String(preferences.interfaceSize ?? 100)}
        onChange={(value) => change({ interfaceSize: Number(value) })}
        options={SIZES.map((value) => ({
          value: String(value),
          label: t("options.accessibility.percent", { value }),
        }))}
      />
      <SwitchSetting
        usual={wantsContrast}
        name="highContrast"
        label={t("options.accessibility.contrast")}
        text={t("options.accessibility.contrastText")}
      />
      <SwitchSetting
        name="dyslexiaFont"
        label={t("options.accessibility.dyslexia")}
        text={t("options.accessibility.dyslexiaText")}
      />
      <SwitchSetting
        name="lessMotion"
        label={t("options.appearance.motion")}
        text={t("options.appearance.motionText")}
      />
      <SwitchSetting
        name="readingRuler"
        label={t("options.accessibility.ruler")}
        text={t("options.accessibility.rulerText")}
      />
      <SwitchSetting
        name="largeTargets"
        label={t("options.accessibility.targets")}
        text={t("options.accessibility.targetsText")}
      />
    </SettingsFrame>
  );
}
