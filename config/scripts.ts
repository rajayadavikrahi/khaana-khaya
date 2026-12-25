import type { LanguageId } from "./languages";

/**
 * Lines spoken by code, never by the AI. The AI disclosure opens every call and
 * cannot be skipped. A language can only be enabled once it has all of these,
 * written properly by a speaker of that language (not machine-romanised).
 */
export type FixedLines = {
  /** Opens every call. */
  aiDisclosure: string;
  /** Said when the time cap is reached. */
  timeUp: string;
  /** Said when the AI fails twice in a row. */
  safeFallback: string;
};

export const fixedLines: Partial<Record<LanguageId, FixedLines>> = {
  hi: {
    aiDisclosure: "मैं AI मम्मी हूँ, असली वाली से कम गुस्सा करती हूँ।",
    timeUp: "चलो बेटा, अब मैं phone रखती हूँ। खाना time पे खाना, ठीक है?",
    safeFallback: "अरे, line थोड़ी खराब है। बस इतना बताओ, खाना खाया?",
  },
  en: {
    aiDisclosure: "I am AI Mummy. I get less angry than the real one.",
    timeUp: "Okay beta, I have to go now. Eat on time, okay?",
    safeFallback: "Sorry, the line is a bit bad. Just tell me, did you eat?",
  },
};
