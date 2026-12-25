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
  },
  decisions: {
    model: "sarvam-prism",
  },
  vision: {
    model: "gemma4",
  },
  stockVoice: {
    model: "bulbul:v4-flash",
  },
  clonedVoice: {
    encoding: "linear16",
  },
} as const;
