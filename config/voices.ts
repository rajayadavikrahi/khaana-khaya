/**
 * Stock "AI Mummy" voice candidates (bulbul:v4-flash). Sarvam's Voices guide gives
 * no age or tone for any speaker, so these are shortlisted by name and style and
 * chosen by ear: `bun run spike:stock` renders each one. The chosen speaker per
 * language goes into config/languages.ts as `stockSpeaker`.
 * Source: docs.sarvam.ai/api/api-guides-tutorials/text-to-speech/voices (read 25 Dec 2026).
 */
export const stockVoiceCandidates = {
  hi: ["roopa_hi_companion", "suman_hi_companion", "ritu_hi_customer_warm", "aparna_hi_customer", "shalini_hi_companion"],
  en: ["aparna_en_companion", "sanchita_en_companion", "roopa_en_conversational", "shalini_en_companion"],
  te: ["kavitha_te_conversation", "pooja_te_conversation"],
  mr: ["ishita_mr_conversational", "neha_mr_narration"],
  gu: ["pooja_gu_conversational"],
  bn: ["roopa_bn_conversational"],
} as const;

/* ---------------- Moods ---------------- */

/** The three moods a reply can have. The model tags each reply; code strips the tag. */
export const moods = ["calm", "scold", "happy"] as const;
export type Mood = (typeof moods)[number];

/** What Mummy records on her page for each mood (her own clip becomes that mood's voice). */
export const moodClip = { minSeconds: 5, maxSeconds: 15 } as const;

/**
 * How each mood shapes the voice. Applied only where the voice supports it
 * (see voiceCapabilities). Sarvam's stock voice ranges: pitch -0.5..0.5,
 * loudness 0.1..2.5, pace 0.5..2.0.
 */
export const moodProsody: Record<Mood, { pace: number; pitch: number; loudness: number }> = {
  calm: { pace: 1.0, pitch: 0, loudness: 1.0 },
  scold: { pace: 1.08, pitch: 0.08, loudness: 1.35 },
  happy: { pace: 1.06, pitch: 0.16, loudness: 1.2 },
};

/**
 * Which knobs each voice really has today (read from the sarvamai 1.1.25 types).
 * Cloned voices: only pace, plus a reference clip per mood. When Sarvam adds
 * pitch, loudness or emotion to cloning, flip the flag here; the call code
 * already passes them through.
 */
export const voiceCapabilities = {
  stock: { pace: true, pitch: true, loudness: true, emotion: false, moodClips: false },
  cloned: { pace: true, pitch: false, loudness: false, emotion: false, moodClips: true },
} as const;
