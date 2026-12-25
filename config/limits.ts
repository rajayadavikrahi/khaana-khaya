/**
 * Hard limits. Every number that caps spending or behaviour lives here.
 * Values that can be overridden from env (DAILY_CREDIT_CAP etc.) are defaults only;
 * the server reads the env override through server/env.ts.
 */
export const limits = {
  call: {
    /** Vercel free plan kills functions at 300 s, so calls stop well before that. */
    maxSeconds: 180,
    /** The demo call on the landing page, no login. */
    demoMaxSeconds: 60,
    /** Signed call ticket lifetime. */
    ticketTtlSeconds: 60,
    /** First tuning value for end-of-speech detection. */
    silenceWindowMs: 500,
    /** Before the hard cap, Mummy wraps up with the fixed time-up line. */
    wrapUpBeforeEndSeconds: 8,
    /** Max size of one audio frame from the browser. */
    maxClientFrameBytes: 64_000,
    /**
     * Talking over Mummy. The browser stops her audio when the mic stays above
     * this level for this long (echo cancellation keeps her own voice below it).
     */
    bargeIn: { enabled: true, peakThreshold: 0.22, holdMs: 280 },
    /** Target: user's last word to Mummy's first sound. */
    targetReplyLatencyMs: 1500,
  },
  perUser: {
    maxCallsPerDayDefault: 5,
  },
  perIp: {
    demoCallsPerDay: 2,
    /** Landing-page "Try the Bahana Meter" checks. Each costs a fraction of a paisa. */
    bahanaChecksPerDay: 30,
  },
  global: {
    dailyCreditCapDefault: 150,
    maxConcurrentCallsDefault: 10,
  },
  dodges: {
    /** Dodges in one day before the real Mummy is told. Counted in code, never by the AI. */
    perDayBeforeAlert: 3,
  },
  audio: {
    sampleRate: 16_000,
    /** Sarvam STT rejects larger frames. */
    maxFrameBytes: 16_000,
  },
  voiceSample: {
    minSeconds: 10,
    maxSeconds: 15,
  },
  mummyNotes: {
    maxTalkSeconds: 120,
  },
  setupLink: {
    ttlHours: 72,
  },
  retention: {
    transcriptDays: 30,
  },
} as const;
