/**
 * Every Sarvam model name and fixed parameter. Nothing else in the code should
 * contain a model string.
 */
export const models = {
  speechToText: {
    model: "saaras:v4",
    mode: "codemix",
    streamType: "fast",
    sampleRate: "16000",
    encoding: "linear16",
  },
  conversation: {
    model: "sarvam-105b-conversations",
    /** Replies are one or two short sentences; code stops her after this many. */
    maxTokens: 90,
    maxSentencesPerReply: 2,
    maxCharsPerReply: 160,
    temperature: 0.8,
    timeoutSeconds: 10,
    /** If no words arrive this fast, give up on this attempt (then retry once, then the safe line). */
    firstTokenTimeoutMs: 4000,
  },
  decisions: {
    model: "sarvam-prism",
  },
  vision: {
    model: "gemma4",
    /** Largest photo we accept from the browser, as a base64 data URL. */
    maxDataUrlChars: 700_000,
  },
  stockVoice: {
    model: "bulbul:v4-flash",
    outputSampleRate: 22_050,
    reconnectAttempts: 1,
  },
  clonedVoice: {
    encoding: "linear16",
    /** Sarvam's native output rate; asking for it avoids a resample. */
    outputSampleRate: 22_050,
    /** The SDK retries 30 times by default. A call can't wait that long. */
    reconnectAttempts: 1,
    connectTimeoutSeconds: 8,
  },
} as const;
