const DEVICE_KEY = "reader-voice";

/** Each device has its own voices, so what is chosen among them stays in it. */
type VoiceChoice = {
  /** Address of the voice for each language. Without it, the one that the device prefers. */
  voices: Record<string, string>;
  rate: number;
};

export const RATES = [0.75, 1, 1.25, 1.5, 1.75, 2];

export const canSpeak = "speechSynthesis" in globalThis;
const baseOf = (language: string) => language.toLowerCase().split(/[-_]/)[0] ?? "";

export function readVoiceChoice(): VoiceChoice {
  try {
    const { voices = {}, rate = 1 } = JSON.parse(localStorage.getItem(DEVICE_KEY) ?? "{}");
    return { voices, rate: RATES.includes(rate) ? rate : 1 };
  } catch {
    return { voices: {}, rate: 1 };
  }
}

export function changeVoiceChoice(change: Partial<VoiceChoice>) {
  try {
    localStorage.setItem(DEVICE_KEY, JSON.stringify({ ...readVoiceChoice(), ...change }));
  } catch {
    // It lasts until the page is closed.
  }
}

/** Voices of the device for a language. */
export const voicesFor = (language: string) =>
  canSpeak ? speechSynthesis.getVoices().filter(({ lang }) => baseOf(lang) === baseOf(language)) : [];

export const chosenVoice = (language: string) => readVoiceChoice().voices[baseOf(language)] ?? "";

export const chooseVoice = (language: string, address: string) => {
  const { voices } = readVoiceChoice();
  const { [baseOf(language)]: _, ...others } = voices;
  changeVoiceChoice({ voices: address ? { ...others, [baseOf(language)]: address } : others });
};

/** Says a text with the voice of the device. Returns how to cut it. */
export function say(text: string, language: string, finish: (result: "end" | "error") => void) {
  const { rate } = readVoiceChoice();
  const address = chosenVoice(language);
  const voices = voicesFor(language);
  const voice =
    voices.find(({ voiceURI }) => voiceURI === address) ?? voices.find((one) => one.default) ?? voices[0];
  const utterance = new SpeechSynthesisUtterance(text);
  utterance.lang = voice?.lang ?? language;
  utterance.rate = rate;
  if (voice) utterance.voice = voice;
  utterance.onend = () => finish("end");
  utterance.onerror = () => finish("error");
  speechSynthesis.speak(utterance);
  return () => {
    // Kept until here: some browsers forget an utterance that nobody holds, and its end never comes.
    utterance.onend = null;
    utterance.onerror = null;
    speechSynthesis.cancel();
  };
}
