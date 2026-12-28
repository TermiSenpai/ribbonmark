import type { WorkKind } from "@app/content";
import { ChipGroup, SelectField, SliderField, StepperField, ThemePicker } from "@app/ui";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import type { ComicLayout } from "../reading/comic.ts";
import type { AllSettings, EffectiveSettings, ScopeName } from "../reading/settings.ts";
import { SIZE } from "../reading/use-reader-settings.ts";
import { ComicSettings } from "./comic-settings.tsx";

export function ReaderSettingsForm({
  settings,
  kind,
  comic,
  animations,
  onChange,
}: {
  settings: EffectiveSettings;
  kind: WorkKind;
  /** How the pictures are laid out, when the chapter is not a text. */
  comic: ComicLayout | null;
  /** Only in chapters that have something that moves. */
  animations: { paused: boolean; onChange: (paused: boolean) => void } | undefined;
  onChange: (scope: ScopeName, change: AllSettings) => void;
}) {
  const { t } = useTranslation();
  const [scope, setScope] = useState<ScopeName>("work");
  const change = (value: AllSettings) => onChange(scope, value);
  return (
    <>
      <ChipGroup
        label={t("settings.scope")}
        value={scope}
        onChange={setScope}
        options={[
          { value: "work", label: t("settings.scopeWork") },
          { value: "kind", label: t(`settings.scopeKind.${kind}`) },
          { value: "all", label: t("settings.scopeAll") },
        ]}
      />
      {comic ? (
        <ComicSettings settings={settings} layout={comic} onChange={change} />
      ) : (
        <TextSettings settings={settings} onChange={change} />
      )}
      {animations && (
        <ChipGroup
          label={t("settings.animations")}
          value={animations.paused ? "still" : "moving"}
          onChange={(value) => animations.onChange(value === "still")}
          options={[
            { value: "moving", label: t("settings.moving") },
            { value: "still", label: t("settings.still") },
          ]}
        />
      )}
    </>
  );
}

function TextSettings({
  settings,
  onChange: change,
}: {
  settings: EffectiveSettings;
  onChange: (change: AllSettings) => void;
}) {
  const { t, i18n } = useTranslation();
  return (
    <>
      <ThemePicker
        label={t("settings.theme")}
        value={settings.theme}
        onChange={(theme) => change({ theme })}
        options={(["night", "black", "mist", "sepia", "paper"] as const).map((value) => ({
          value: value as EffectiveSettings["theme"],
          label: t(`settings.${value}`),
        }))}
      />
      <SelectField
        label={t("settings.font")}
        value={settings.font}
        onChange={(font) => change({ font })}
        options={[
          { value: "read", label: "Literata" },
          { value: "ui", label: "Archivo" },
          { value: "dyslexia", label: "OpenDyslexic" },
        ]}
      />
      <SliderField
        label={t("settings.size")}
        value={settings.size}
        valueText={String(settings.size)}
        min={SIZE.min}
        max={SIZE.max}
        step={1}
        onChange={(size) => change({ size })}
      />
      <SliderField
        label={t("settings.measure")}
        value={settings.measure}
        valueText={t("settings.letters", { count: settings.measure })}
        min={45}
        max={85}
        step={1}
        onChange={(measure) => change({ measure })}
      />
      <StepperField
        label={t("settings.lineHeight")}
        value={settings.lineHeight}
        valueText={settings.lineHeight.toLocaleString(i18n.language, { minimumFractionDigits: 1 })}
        min={1.3}
        max={2}
        step={0.1}
        increaseLabel={t("settings.increase")}
        decreaseLabel={t("settings.decrease")}
        onChange={(lineHeight) => change({ lineHeight })}
      />
      <ChipGroup
        label={t("settings.paragraphs")}
        value={settings.paragraphs}
        onChange={(paragraphs) => change({ paragraphs })}
        options={[
          { value: "spaced", label: t("settings.spaced") },
          { value: "indented", label: t("settings.indented") },
        ]}
      />
      <ChipGroup
        label={t("settings.turning")}
        value={settings.turning}
        onChange={(turning) => change({ turning })}
        options={[
          { value: "scroll", label: t("settings.scroll") },
          { value: "pages", label: t("settings.pages") },
          { value: "spread", label: t("settings.spread") },
        ]}
      />
    </>
  );
}
