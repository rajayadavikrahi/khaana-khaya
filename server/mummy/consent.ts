import { randomInt } from "node:crypto";
import { fill, mummyCopy, type MummyLang } from "../../config/mummy-copy";
import { models } from "../../config/models";
import { pricingInr } from "../../config/pricing";
import { openBytes, sealBytes } from "../crypto/seal";
import { redis } from "../redis";
import { sarvam } from "../sarvam/client";
import { transcribePcm } from "../sarvam/stt";

/**
 * Spoken consent. She reads a sentence that ends with a random two-digit code
 * shown on her screen, so a pre-recorded file can't pass. Saaras transcribes
 * it; Prism checks that it gives permission and includes the code.
 */
const ttl = 20 * 60;
const challengeKey = (mummyId: string) => `consent:code:${mummyId}`;
const passedKey = (mummyId: string) => `consent:pcm:${mummyId}`;
export const consentThreshold = 0.75;

export async function newChallenge(mummyId: string): Promise<string> {
  const code = String(randomInt(11, 100));
  await redis().set(challengeKey(mummyId), code, { ex: ttl });
  return code;
}

export function consentSentence(lang: MummyLang, name: string, child: string, code: string): string {
  return fill(mummyCopy[lang].consentSentence, { name, child, code });
}

export type ConsentResult = { ok: true; transcript: string; score: number; costInr: number } | { ok: false; reason: "no_challenge" | "not_clear"; score: number; costInr: number };

export async function checkConsent(input: {
  mummyId: string;
  lang: MummyLang;
  sttCode: string;
  name: string;
  child: string;
  pcm: Uint8Array;
}): Promise<ConsentResult> {
  const code = await redis().get<string | number>(challengeKey(input.mummyId));
  if (code === null) return { ok: false, reason: "no_challenge", score: 0, costInr: 0 };
  const expected = consentSentence(input.lang, input.name, input.child, String(code));

  const stt = await transcribePcm(input.pcm, input.sttCode);
  let costInr = (stt.seconds / 60) * pricingInr.speechToTextPerMinute;

  const res = await sarvam().decisions.create(
    {
      model: models.decisions.model,
      state: { expected_sentence: expected, what_she_said: stt.text, code: String(code) },
      questions: {
        consent: {
          type: "noul",
          instructions: `Did she clearly give permission for Khaana Khaya to use her voice for calls to ${input.child}, and say the code ${code}?`,
          criteria: {
            true: "What she said matches the meaning of the expected sentence in any language, gives permission, and includes the code (as digits or spoken words).",
            false: "Permission is missing or refused, it is about something else, it is mostly silence or noise, or the code is missing or different.",
          },
        },
      },
    },
    { timeoutInSeconds: 15, maxRetries: 1 },
  );
  costInr += (res.usage.input_tokens / 1e6) * pricingInr.prismPerMillionTokens;
  const answer = res.answers.consent;
  const score = answer && "noul" in answer ? answer.noul : 0;
  if (score < consentThreshold) return { ok: false, reason: "not_clear", score, costInr };

  // Single use: the code can't be replayed, and the verified recording is kept briefly for the voice.
  await redis().del(challengeKey(input.mummyId));
  await redis().set(passedKey(input.mummyId), sealBytes(input.pcm), { ex: ttl });
  return { ok: true, transcript: stt.text, score, costInr };
}

export async function takeConsentPcm(mummyId: string): Promise<Uint8Array | null> {
  const sealed = await redis().get<string>(passedKey(mummyId));
  return sealed ? openBytes(sealed) : null;
}

export async function clearConsentPcm(mummyId: string): Promise<void> {
  await redis().del(passedKey(mummyId));
}
