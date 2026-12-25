/**
 * Supported languages. A language is only `enabled` after a full test call in it
 * passes (see Step 8 of the brief). Stock voice speaker IDs are filled in from
 * Sarvam's Voices guide in Step 2; until then they are null and the language
 * cannot use the stock voice.
 */
export type LanguageConfig = {
  /** Our own key. */
  id: string;
  /** Name in English. */
  name: string;
  /** Name in its own script. */
  nativeName: string;
  /** Script the LLM must write in, because cloned voices reject romanised text. */
  script: string;
  /** Code for speech-to-text. */
  sttCode: string;
  /** Code for voice cloning. Differs from sttCode for Odia. */
  cloneCode: string;
  /** Bulbul speaker ID, or null until chosen. */
  stockSpeaker: string | null;
  enabled: boolean;
};

export const languages = [
  // Stock speakers are provisional picks from config/voices.ts until chosen by ear at STOP 2.
  { id: "hi", name: "Hindi", nativeName: "हिन्दी", script: "Devanagari", sttCode: "hi-IN", cloneCode: "hi-IN", stockSpeaker: "roopa_hi_companion", enabled: true },
  { id: "en", name: "English", nativeName: "English", script: "Latin", sttCode: "en-IN", cloneCode: "en-IN", stockSpeaker: "aparna_en_companion", enabled: true },
  { id: "ta", name: "Tamil", nativeName: "தமிழ்", script: "Tamil", sttCode: "ta-IN", cloneCode: "ta-IN", stockSpeaker: null, enabled: false },
  { id: "bn", name: "Bengali", nativeName: "বাংলা", script: "Bengali", sttCode: "bn-IN", cloneCode: "bn-IN", stockSpeaker: null, enabled: false },
  { id: "te", name: "Telugu", nativeName: "తెలుగు", script: "Telugu", sttCode: "te-IN", cloneCode: "te-IN", stockSpeaker: null, enabled: false },
  // Enabled after a full fake-caller test call in Marathi passed (bun run test:call --lang mr).
  { id: "mr", name: "Marathi", nativeName: "मराठी", script: "Devanagari", sttCode: "mr-IN", cloneCode: "mr-IN", stockSpeaker: "ishita_mr_conversational", enabled: true },
  { id: "gu", name: "Gujarati", nativeName: "ગુજરાતી", script: "Gujarati", sttCode: "gu-IN", cloneCode: "gu-IN", stockSpeaker: null, enabled: false },
  { id: "kn", name: "Kannada", nativeName: "ಕನ್ನಡ", script: "Kannada", sttCode: "kn-IN", cloneCode: "kn-IN", stockSpeaker: null, enabled: false },
  { id: "ml", name: "Malayalam", nativeName: "മലയാളം", script: "Malayalam", sttCode: "ml-IN", cloneCode: "ml-IN", stockSpeaker: null, enabled: false },
  { id: "pa", name: "Punjabi", nativeName: "ਪੰਜਾਬੀ", script: "Gurmukhi", sttCode: "pa-IN", cloneCode: "pa-IN", stockSpeaker: null, enabled: false },
  { id: "or", name: "Odia", nativeName: "ଓଡ଼ିଆ", script: "Odia", sttCode: "or-IN", cloneCode: "od-IN", stockSpeaker: null, enabled: false },
] as const satisfies readonly LanguageConfig[];

export type LanguageId = (typeof languages)[number]["id"];

export const defaultLanguageId: LanguageId = "hi";

export function findLanguage(id: string): LanguageConfig | undefined {
  return languages.find((l) => l.id === id);
}
export const defaultTimeZone = "Asia/Kolkata";
