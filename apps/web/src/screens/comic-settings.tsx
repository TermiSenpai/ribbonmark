import { ChipGroup, SliderField, SwitchRow } from "@app/ui";
import { useTranslation } from "react-i18next";
import type { ComicLayout } from "../reading/comic.ts";
import type { AllSettings, EffectiveSettings } from "../reading/settings.ts";

/** What can be chosen for pages of pictures or for a strip. */
export function ComicSettings({
  settings,
  layout: { look, direction },
  onChange,
}: {
  settings: EffectiveSettings;
  layout: ComicLayout;
  onChange: (change: AllSettings) => void;
}) {
  const { t } = useTranslation();
  const percent = (value: number) => t("reader.percent", { percent: value });
  return (
    <>
      {look.kind === "strip" ? (
        <>
          <SliderField
            label={t("settings.stripWidth")}
            value={settings.stripWidth}
            valueText={t("settings.pixels", { count: settings.stripWidth })}
            min={320}
            max={1200}
            step={20}
            onChange={(stripWidth) => onChange({ stripWidth })}
          />
          <SliderField
            label={t("settings.stripGap")}
            value={settings.stripGap}
            valueText={t("settings.pixels", { count: settings.stripGap })}
            min={0}
            max={80}
            step={4}
            onChange={(stripGap) => onChange({ stripGap })}
          />
        </>
      ) : (
        <>
          <ChipGroup
            label={t("settings.pageView")}
            value={settings.pageView}
            onChange={(pageView) => onChange({ pageView })}
            options={[
              { value: "auto", label: t("settings.pageAuto") },
              { value: "one", label: t("settings.pageOne") },
              { value: "two", label: t("settings.pageTwo") },
            ]}
          />
          {look.columns === 2 && (
            <SwitchRow
              label={t("settings.coverAlone")}
              checked={settings.coverAlone}
              onChange={(coverAlone) => onChange({ coverAlone })}
            />
          )}
          <ChipGroup
            label={t("settings.direction")}
            value={direction}
            onChange={(value) => onChange({ direction: value })}
            options={[
              { value: "rtl", label: t("settings.japanese") },
              { value: "ltr", label: t("settings.western") },
            ]}
          />
          <ChipGroup
            label={t("settings.fit")}
            value={settings.fit}
            onChange={(fit) => onChange({ fit })}
            options={[
              { value: "screen", label: t("settings.fitScreen") },
              { value: "width", label: t("settings.fitWidth") },
              { value: "height", label: t("settings.fitHeight") },
              { value: "original", label: t("settings.fitOriginal") },
            ]}
          />
          <SwitchRow
            label={t("settings.trim")}
            checked={settings.trim}
            onChange={(trim) => onChange({ trim })}
          />
        </>
      )}
      <ChipGroup
        label={t("settings.backdrop")}
        value={settings.backdrop}
        onChange={(backdrop) => onChange({ backdrop })}
        options={[
          { value: "black", label: t("settings.black") },
          { value: "night", label: t("settings.grey") },
          { value: "paper", label: t("settings.paper") },
        ]}
      />
      <SliderField
        label={t("settings.brightness")}
        value={settings.brightness}
        valueText={percent(settings.brightness)}
        min={40}
        max={110}
        step={5}
        onChange={(brightness) => onChange({ brightness })}
      />
      <SliderField
        label={t("settings.contrast")}
        value={settings.contrast}
        valueText={percent(settings.contrast)}
        min={50}
        max={150}
        step={5}
        onChange={(contrast) => onChange({ contrast })}
      />
      <SwitchRow
        label={t("settings.greyscale")}
        checked={settings.greyscale}
        onChange={(greyscale) => onChange({ greyscale })}
      />
    </>
  );
}
