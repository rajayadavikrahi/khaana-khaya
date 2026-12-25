/**
 * Real phone calls. Bolna (bolna.ai) dials the number from its shared Indian
 * numbers and handles the phone line and listening. What Mummy says and how she
 * sounds come from our own server: Bolna calls our OpenAI-compatible chat and
 * speech endpoints, which run Sarvam 105B and her cloned voice.
 *
 * Checked against Bolna's docs on 25 December 2026.
 */
export const phone = {
  provider: "bolna",
  apiBase: "https://api.bolna.ai",
  /** Names registered once in Bolna by `bun run setup:phone`. */
  customModelName: "khaana-khaya-mummy",
  customVoiceName: "khaana-khaya-mummy",
  /** Bolna wants a model family for custom models; ours is not one of theirs, so the closest. */
  customModelFamily: "llama",
  /** Bolna's listening: Sarvam's own speech recognition. */
  transcriber: { provider: "sarvam", model: "saaras:v4" },
  /** Bolna's phone line for its shared numbers. */
  telephony: "plivo",
  /** Speech our server returns to Bolna (it converts it for the phone line). */
  ttsSampleRate: 16_000,
  /** End the call after this much silence. */
  hangupAfterSilenceSeconds: 12,
  /** Bolna's servers send webhooks from these addresses (docs, Dec 2026). We re-read every call from Bolna's API anyway. */
  webhookIps: ["13.203.39.153", "13.126.9.249", "13.202.133.53"],
  /** Statuses after which a call will not change any more. */
  terminalStatuses: ["completed", "no-answer", "busy", "failed", "canceled", "stopped", "error", "balance-low", "call-disconnected"],
  /**
   * Worst case per minute of a phone call, in rupees: Bolna's Standard rate
   * ($0.06/min, platform, listening and Indian telephony) at ₹90 a dollar plus
   * 18% GST on top-ups, plus our own Sarvam reply and voice cost (₹3).
   */
  worstCostInrPerMinute: 10,
  /** For converting Bolna's call cost (US cents) into the ledger. Includes GST. */
  inrPerUsd: 90 * 1.18,
  /** A phone call needs at least this long left in the month to start. */
  minSeconds: 45,
  verification: {
    /** The code is read out twice on a short call. */
    digits: 4,
    ttlSeconds: 10 * 60,
    maxCallsPerDay: 3,
    maxChecks: 5,
    callSeconds: 40,
  },
} as const;

/** Bolna's transcriber takes plain ISO 639-1 codes ("hi", not "hi-IN"). */
export function bolnaLanguage(languageId: string): string {
  return languageId === "od" ? "or" : languageId;
}
