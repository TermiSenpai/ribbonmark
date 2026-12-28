import { ChipGroup, SelectField, SettingRow, SwitchRow } from "@app/ui";
import { usePreferences } from "../../api.ts";

type Switches = {
  [Name in keyof Preferences]-?: boolean extends Preferences[Name] ? Name : never;
}[keyof Preferences];
type Preferences = ReturnType<typeof usePreferences>["preferences"];

/** A preference that is on or off. */
export function SwitchSetting({
  name,
  label,
  text,
  usual = false,
}: {
  name: Switches;
  label: string;
  text?: string;
  /** What holds until it is chosen. */
  usual?: boolean;
}) {
  const { preferences, change } = usePreferences();
  return (
    <SwitchRow
      divided
      label={label}
      {...(text !== undefined && { text })}
      checked={(preferences[name] as boolean | undefined) ?? usual}
      onChange={(value) => change({ [name]: value })}
    />
  );
}

/** One choice out of a few: in view while they fit, in a list when they do not. */
export function ChoiceSetting<T extends string>({
  label,
  text,
  options,
  value,
  onChange,
  asList = false,
}: {
  label: string;
  text?: string;
  options: { value: T; label: string }[];
  value: T;
  onChange: (value: T) => void;
  asList?: boolean;
}) {
  const Control = asList ? SelectField : ChipGroup;
  return (
    <SettingRow label={label} text={text}>
      <Control hideLabel label={label} options={options} value={value} onChange={onChange} />
    </SettingRow>
  );
}
