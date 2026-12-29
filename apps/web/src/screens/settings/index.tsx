import type { ComponentType } from "react";
import { AccessibilitySettings } from "./accessibility.tsx";
import { AccountSettings } from "./account.tsx";
import { AppearanceSettings } from "./appearance.tsx";
import { SettingsMenu } from "./frame.tsx";
import { MediaSettings } from "./media.tsx";
import { NoticeSettings } from "./notices.tsx";
import type { SettingsPage } from "./pages.ts";
import { PrivacySettings } from "./privacy.tsx";
import { ReadingSettings } from "./reading.tsx";
import { ShortcutSettings } from "./shortcuts.tsx";

const screens: Record<SettingsPage, ComponentType> = {
  account: AccountSettings,
  appearance: AppearanceSettings,
  reading: ReadingSettings,
  media: MediaSettings,
  notices: NoticeSettings,
  accessibility: AccessibilitySettings,
  shortcuts: ShortcutSettings,
  privacy: PrivacySettings,
};

export function SettingsScreen({ page }: { page?: SettingsPage | undefined }) {
  if (!page) return <SettingsMenu first={<AppearanceSettings />} />;
  const Screen = screens[page];
  return <Screen />;
}
