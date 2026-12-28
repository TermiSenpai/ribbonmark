import type { ShortcutAction } from "@app/api-contract";
import { Button, KeyField, SettingRow } from "@app/ui";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { usePreferences } from "../../api.ts";
import { useMedia } from "../../library/use-media.ts";
import { clashOf, keysOf, keyText } from "../../reading/shortcuts.ts";
import { SettingsFrame } from "./frame.tsx";
import { ChoiceSetting } from "./rows.tsx";

/** Actions that go in the same row, because they are the two sides of one. */
const rows: { id: string; actions: ShortcutAction[] }[] = [
  { id: "turn", actions: ["back", "forward"] },
  { id: "contents", actions: ["contents"] },
  { id: "settings", actions: ["settings"] },
  { id: "bookmark", actions: ["bookmark"] },
  { id: "voice", actions: ["voice"] },
  { id: "chapters", actions: ["previousChapter", "nextChapter"] },
  { id: "fullscreen", actions: ["fullscreen"] },
  { id: "animations", actions: ["animations"] },
];

export function ShortcutSettings() {
  const { t } = useTranslation();
  const { preferences, change } = usePreferences();
  const hasKeyboard = useMedia("(any-hover: hover)");
  const [problem, setProblem] = useState<{ action: ShortcutAction; text: string } | null>(null);
  const { touchZones = "normal", shortcuts = {} } = preferences;
  const keys = keysOf(preferences);
  const name = (action: ShortcutAction) => t(`options.shortcuts.actions.${action}`);
  const isChanged = Object.keys(shortcuts).length > 0;
  const changeKey = (action: ShortcutAction, key: string) => {
    const clash = clashOf(keys, action, key);
    if (clash) {
      const shown = keyText(key);
      const text =
        clash === "reserved"
          ? t("options.shortcuts.reserved", { key: shown })
          : t("options.shortcuts.used", { key: shown, action: name(clash) });
      setProblem({ action, text });
      return;
    }
    setProblem(null);
    change({ shortcuts: { ...shortcuts, [action]: key } });
  };
  return (
    <SettingsFrame
      page="shortcuts"
      actions={
        isChanged && (
          <Button
            variant="outline"
            onClick={() => {
              setProblem(null);
              change({ shortcuts: {} });
            }}
          >
            {t("options.shortcuts.reset")}
          </Button>
        )
      }
    >
      <ChoiceSetting
        label={t("options.shortcuts.preset")}
        text={t(`options.shortcuts.zones.${touchZones}`)}
        value={touchZones}
        onChange={(value) => {
          setProblem(null);
          change({ touchZones: value, shortcuts: {} });
        }}
        options={(["normal", "oneHand", "leftHanded"] as const).map((value) => ({
          value,
          label: t(`options.shortcuts.presets.${value}`),
        }))}
      />
      {hasKeyboard &&
        rows.map(({ id, actions }) => (
          <SettingRow
            key={id}
            label={
              actions.length > 1
                ? t(`options.shortcuts.rows.${id as "turn" | "chapters"}`)
                : name(actions[0]!)
            }
            problem={problem && actions.includes(problem.action) ? problem.text : undefined}
          >
            {actions.map((action) => (
              <KeyField
                key={action}
                label={name(action)}
                value={keyText(keys[action])}
                waiting={t("options.shortcuts.waiting")}
                onChange={(key) => changeKey(action, key)}
              />
            ))}
          </SettingRow>
        ))}
    </SettingsFrame>
  );
}
