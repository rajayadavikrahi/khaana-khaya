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
  /** Said when the AI fails twice in a row, or every sentence broke a hard limit. */
  safeFallback: string;
  /** Said by code when the Bahana Meter scores an answer high. */
  askPhoto: string;
  /** Said when the user stops answering for a while. */
  stillThere: string;
  /** Said when a dropped call reconnects. */
  resumed: string;
};

export const fixedLines: Partial<Record<LanguageId, FixedLines>> = {
  hi: {
    aiDisclosure: "मैं AI मम्मी हूँ, असली वाली से कम गुस्सा करती हूँ।",
    timeUp: "चलो बेटा, अब मैं phone रखती हूँ। खाना time पे खाना, ठीक है?",
    safeFallback: "अरे, line थोड़ी खराब है। बस इतना बताओ, खाना खाया?",
    askPhoto: "अच्छा जी? तो plate की photo भेजो, अभी।",
    stillThere: "Hello? सुनाई दे रहा है?",
    resumed: "हाँ, line कट गई थी। हाँ तो, बताओ?",
  },
  mr: {
    aiDisclosure: "मी AI मम्मी आहे, खऱ्या मम्मीपेक्षा कमी रागावते.",
    timeUp: "चल बाळा, आता मी phone ठेवते. वेळेवर जेवण कर, बरं का?",
    safeFallback: "अरे, line जरा खराब आहे. फक्त एवढं सांग, जेवण झालं का?",
    askPhoto: "हो का? मग ताटाचा photo पाठव, आत्ताच.",
    stillThere: "Hello? ऐकू येतंय का?",
    resumed: "हां, line कट झाली होती. बरं, सांग?",
  },
  en: {
    aiDisclosure: "I am AI Mummy. I get less angry than the real one.",
    timeUp: "Okay beta, I have to go now. Eat on time, okay?",
    safeFallback: "Sorry, the line is a bit bad. Just tell me, did you eat?",
    askPhoto: "Oh really? Then send me a photo of your plate, right now.",
    stillThere: "Hello? Can you hear me?",
    resumed: "Sorry, the line dropped. So, tell me?",
  },
};
