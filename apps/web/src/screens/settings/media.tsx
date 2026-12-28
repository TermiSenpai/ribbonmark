import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { usePreferences } from "../../api.ts";
import { forgetPausedAnimations } from "../../reading/use-animations.ts";
import { canSpeak, chooseVoice, chosenVoice, voicesFor } from "../../reading/voices.ts";
import { SettingsFrame } from "./frame.tsx";
import { ChoiceSetting, SwitchSetting } from "./rows.tsx";

export function MediaSettings() {
  const { t } = useTranslation();
  const { preferences, change } = usePreferences();
  return (
    <SettingsFrame page="media">
      <ChoiceSetting
        label={t("options.media.animations")}
        text={t("options.media.animationsText")}
        value={preferences.animations ?? "always"}
        onChange={(animations) => {
          // What was stopped in a chapter would hide what is chosen here.
          forgetPausedAnimations();
          change({ animations });
        }}
        options={(["always", "touch", "still"] as const).map((value) => ({
          value,
          label: t(`options.media.animationsOptions.${value}`),
        }))}
      />
      <SwitchSetting
        name="autoplaysVideos"
        label={t("options.media.autoplay")}
        text={t("options.media.autoplayText")}
      />
      <SwitchSetting
        name="showsSubtitles"
        label={t("options.media.subtitles")}
        text={t("options.media.subtitlesText")}
      />
      {canSpeak && <VoiceSetting />}
      <SwitchSetting
        name="describesPictures"
        label={t("options.media.describe")}
        text={t("options.media.describeText")}
      />
      <SwitchSetting name="savesData" label={t("options.media.data")} text={t("options.media.dataText")} />
    </SettingsFrame>
  );
}

function VoiceSetting() {
  const { t, i18n } = useTranslation();
  const { language } = i18n;
  const [voices, setVoices] = useState(() => voicesFor(language));
  const [chosen, setChosen] = useState(() => chosenVoice(language));
  useEffect(() => {
    // Some browsers take a while to know their voices.
    const update = () => setVoices(voicesFor(language));
    speechSynthesis.addEventListener?.("voiceschanged", update);
    return () => speechSynthesis.removeEventListener?.("voiceschanged", update);
  }, [language]);
  return (
    <ChoiceSetting
      asList
      label={t("options.media.voice")}
      text={t(voices.length > 0 ? "options.media.voiceText" : "options.media.voiceNone")}
      value={voices.some(({ voiceURI }) => voiceURI === chosen) ? chosen : ""}
      onChange={(address) => {
        chooseVoice(language, address);
        setChosen(address);
      }}
      options={[
        { value: "", label: t("options.media.voiceUsual") },
        ...voices.map(({ voiceURI, name }) => ({ value: voiceURI, label: name })),
      ]}
    />
  );
}
