import { SelectField } from "@app/ui";
import { useTranslation } from "react-i18next";
import { languageChoices, speak } from "../language.ts";

/** Before anybody has come in, it is a choice of this device. */
export function LanguageChoice({ isLabelled = false }: { isLabelled?: boolean }) {
  const { t, i18n } = useTranslation();
  return (
    <SelectField
      hideLabel={!isLabelled}
      label={t("options.appearance.language")}
      options={languageChoices()}
      value={i18n.language}
      onChange={(code) => void speak(code)}
    />
  );
}
