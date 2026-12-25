import { and, eq } from "drizzle-orm";
import type { LanguageConfig } from "../../config/languages";
import { fixedLines } from "../../config/scripts";
import { findLanguage } from "../../config/languages";
import type { Mood } from "../../config/voices";
import { open, openBytes, openJson } from "../crypto/seal";
import { db, schema } from "../db/client";
import type { MummyRow } from "../mummy/link";
import { notesForPrompt, notesSchema } from "../mummy/notes";
import { styleForPrompt, styleSchema } from "../mummy/style";
import { voiceSourceFor } from "../mummy/voice";
import type { VoiceSource } from "../sarvam/cloned-voice";
import type { AddressAs, ReminderKind } from "./prompts";

/** A language can be used for calls only if it is enabled and has its fixed lines and a stock voice. */
export function callableLanguage(id: string): LanguageConfig | null {
  const lang = findLanguage(id);
  if (!lang || !lang.enabled || !lang.stockSpeaker || !(lang.id in fixedLines)) return null;
  return lang;
}

export type UserCallData = {
  mummy: MummyRow | null;
  nickname: string | null;
  notes: string | null;
  /** How she talks, ready for the prompt, or null. */
  style: string | null;
  pace: number | undefined;
  reminderKind: ReminderKind | null;
  reminderLabel: string | null;
  addressAs: AddressAs;
  timeZone: string;
  /** Her saved voice, or null for the stock voice. */
  source: VoiceSource | null;
  /** Her mood clips, only when her voice is on and they were asked for. */
  moodSources: Partial<Record<Mood, VoiceSource>>;
};

/** Everything a call (in the app or on the phone) needs to know about this child and their Mummy. */
export async function loadUserCallData(userId: string, reminderId: string | null, lang: LanguageConfig, opts: { moodClips: boolean }): Promise<UserCallData> {
  const [m] = await db().select().from(schema.mummy).where(eq(schema.mummy.userId, userId)).limit(1);
  let nickname: string | null = null;
  let notes: string | null = null;
  if (m?.notesSealed) {
    const parsed = notesSchema.safeParse(openJson(m.notesSealed));
    if (parsed.success) {
      nickname = parsed.data.nickname;
      notes = notesForPrompt(parsed.data) || null;
    }
  }
  let style: string | null = null;
  let pace: number | undefined;
  if (m?.styleSealed) {
    const parsed = styleSchema.safeParse(openJson(m.styleSealed));
    if (parsed.success) {
      style = styleForPrompt(parsed.data, lang.name);
      pace = parsed.data.pace;
    }
  }
  const [p] = await db()
    .select({ firstName: schema.profile.firstName, addressAs: schema.profile.addressAs, timeZone: schema.profile.timeZone })
    .from(schema.profile)
    .where(eq(schema.profile.userId, userId))
    .limit(1);
  nickname ??= p?.firstName ?? null;
  let reminderKind: ReminderKind | null = null;
  let reminderLabel: string | null = null;
  if (reminderId) {
    const [r] = await db().select().from(schema.reminder).where(and(eq(schema.reminder.id, reminderId), eq(schema.reminder.userId, userId))).limit(1);
    if (r) {
      reminderKind = r.kind;
      reminderLabel = r.labelSealed ? open(r.labelSealed) : null;
    }
  }
  const source = m ? voiceSourceFor(m) : null;
  const moodSources: Partial<Record<Mood, VoiceSource>> = {};
  if (m && source && opts.moodClips) {
    const rows = await db().select({ mood: schema.mummyMood.mood, clip: schema.mummyMood.clipSealed }).from(schema.mummyMood).where(eq(schema.mummyMood.mummyId, m.id));
    for (const r of rows) moodSources[r.mood] = { kind: "ref_audio", base64: Buffer.from(openBytes(r.clip)).toString("base64") };
  }
  return { mummy: m ?? null, nickname, notes, style, pace, reminderKind, reminderLabel, addressAs: p?.addressAs ?? "neutral", timeZone: p?.timeZone ?? "Asia/Kolkata", source, moodSources };
}
