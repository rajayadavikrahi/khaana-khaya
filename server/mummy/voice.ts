import { eq } from "drizzle-orm";
import type { SarvamAI } from "sarvamai";
import { limits } from "../../config/limits";
import { pricingInr } from "../../config/pricing";
import { bestWindow } from "../audio/best-window";
import { pcm16ToWav } from "../audio/wav";
import { openBytes, open, seal, sealBytes } from "../crypto/seal";
import { db, schema } from "../db/client";
import { sarvam } from "../sarvam/client";
import { createClonedVoice, deleteClonedVoice, isCloneLanguageCode, type VoiceSource } from "../sarvam/cloned-voice";
import { describeSarvamError, type SarvamFailure } from "../sarvam/errors";
import type { MummyRow } from "./link";

/** Turns Sarvam's quality checks into plain advice keys the page shows in her language. */
export type VoiceAdvice = "too_noisy" | "too_quiet" | "too_loud" | "too_short" | "no_speech" | "one_voice" | "try_again";

export function adviceFor(f: SarvamFailure): VoiceAdvice {
  const all = [f.message, ...f.failureReasons, ...f.failedChecks].join(" ").toLowerCase();
  if (/noise|snr|background|reverb|echo/.test(all)) return "too_noisy";
  if (/silent|volume|quiet|low level|loudness/.test(all)) return "too_quiet";
  if (/clip|loud|saturat/.test(all)) return "too_loud";
  if (/short|duration|length/.test(all)) return "too_short";
  if (/speaker|multiple|overlap/.test(all)) return "one_voice";
  if (/speech|vad|voice activity/.test(all)) return "no_speech";
  return "try_again";
}

/**
 * Her voice sample. When she talked naturally for long enough, the cleanest
 * ~14 s of that talk (better than reading). Otherwise consent first, then her
 * lines, trimmed to the clip limit.
 */
export function buildSample(consentPcm: Uint8Array, linesPcm: Uint8Array): Uint8Array {
  const naturalSeconds = linesPcm.byteLength / (16_000 * 2);
  if (naturalSeconds >= limits.voiceSample.maxSeconds + 4) return new Uint8Array(bestWindow(linesPcm, limits.voiceSample.maxSeconds - 1).pcm);
  const gap = new Uint8Array(16_000 * 2 * 0.3);
  const all = Buffer.concat([consentPcm, gap, linesPcm]);
  const max = 16_000 * 2 * limits.voiceSample.maxSeconds;
  return new Uint8Array(all.subarray(0, Math.min(all.length, max)));
}

export type CloneOutcome = { ok: true; mode: "saved" | "ref_audio" } | { ok: false; advice: VoiceAdvice };

export async function cloneMummyVoice(row: MummyRow, sample: Uint8Array, cloneCode: string): Promise<CloneOutcome> {
  const wav = pcm16ToWav(sample, 16_000);
  const created = await createClonedVoice({ audio: wav, filename: "mummy.wav", contentType: "audio/wav", name: `mummy-${row.id.slice(0, 8)}`, languageCode: cloneCode });
  if (!created.ok && !created.tierLimit) return { ok: false, advice: adviceFor(created.failure) };
  await db()
    .update(schema.mummy)
    .set({
      voiceKind: "cloned",
      status: "active",
      sarvamVoiceIdSealed: created.ok ? seal(created.voiceId) : null,
      voiceSampleSealed: sealBytes(wav),
      updatedAt: new Date(),
    })
    .where(eq(schema.mummy.id, row.id));
  return { ok: true, mode: created.ok ? "saved" : "ref_audio" };
}

/** Where a call gets her voice from: the saved voice, or her sealed clip when the account limit was hit. */
export function voiceSourceFor(row: Pick<MummyRow, "voiceKind" | "status" | "sarvamVoiceIdSealed" | "voiceSampleSealed">): VoiceSource | null {
  if (row.voiceKind !== "cloned" || row.status === "paused") return null;
  if (row.sarvamVoiceIdSealed) return { kind: "saved", voiceId: open(row.sarvamVoiceIdSealed) };
  if (row.voiceSampleSealed) return { kind: "ref_audio", base64: Buffer.from(openBytes(row.voiceSampleSealed)).toString("base64") };
  return null;
}

/** A short line in her AI voice, as WAV, for her to check. */
export async function previewVoice(row: MummyRow, text: string, cloneCode: string): Promise<{ wav: Uint8Array; costInr: number }> {
  const source = voiceSourceFor({ ...row, status: "active" });
  if (!source) throw new Error("No voice to preview");
  return speakWith(source, text, cloneCode);
}

/** One line in a given voice (her saved voice or one of her mood clips), as WAV. Nothing is stored. */
export async function speakWith(source: VoiceSource, text: string, cloneCode: string): Promise<{ wav: Uint8Array; costInr: number }> {
  if (!isCloneLanguageCode(cloneCode)) throw new Error("Unsupported language");
  const res = await sarvam().voiceCloning.convert(
    {
      text,
      language_code: cloneCode as SarvamAI.VoiceCloningLanguage,
      output_audio_codec: "wav",
      ...(source.kind === "saved" ? { voice_id: source.voiceId } : { ref_audio: { data: Buffer.from(source.base64, "base64"), filename: "ref.wav", contentType: "audio/wav" } }),
    },
    { timeoutInSeconds: 30, maxRetries: 1 },
  );
  const b64 = res.audio_b64 || res.audio;
  return { wav: Uint8Array.from(Buffer.from(b64, "base64")), costInr: (text.length / 1000) * pricingInr.textToSpeechPer1000Chars };
}

/** Deletes her voice from Sarvam and our database. Returns whether Sarvam confirmed it is gone. */
export async function deleteMummyVoice(row: MummyRow): Promise<{ sarvamConfirmed: boolean | null }> {
  let sarvamConfirmed: boolean | null = null;
  if (row.sarvamVoiceIdSealed) {
    try {
      const r = await deleteClonedVoice(open(row.sarvamVoiceIdSealed));
      sarvamConfirmed = r.confirmedGone;
    } catch (err) {
      const f = describeSarvamError(err);
      // Already gone on Sarvam's side counts as deleted.
      sarvamConfirmed = f.status === 404;
      if (!sarvamConfirmed) throw err;
    }
  }
  // Her mood clips are her voice too.
  await db().delete(schema.mummyMood).where(eq(schema.mummyMood.mummyId, row.id));
  await db()
    .update(schema.mummy)
    .set({
      voiceKind: "stock",
      sarvamVoiceIdSealed: null,
      voiceSampleSealed: null,
      consentTranscriptSealed: null,
      consentScore: null,
      updatedAt: new Date(),
    })
    .where(eq(schema.mummy.id, row.id));
  return { sarvamConfirmed };
}
