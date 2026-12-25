import { z } from "zod";
import { reminderDefaults, type ReminderKindId } from "../../config/reminders";
import { api } from "../lib/api";

/** One-tap reminder sets, so nobody has to pick six times by hand. Times come from config. */
export const presets: { id: string; label: string; kinds: ReminderKindId[] }[] = [
  { id: "lunch", label: "Lunch only", kinds: ["lunch"] },
  { id: "meals", label: "Meals", kinds: ["breakfast", "lunch", "dinner"] },
  { id: "full", label: "Meals, water and sleep", kinds: ["breakfast", "lunch", "dinner", "water", "sleep"] },
];

const EVERY_DAY = 127;

export function presetSummary(kinds: ReminderKindId[]): string {
  return kinds.map((k) => `${reminderDefaults[k].label} ${reminderDefaults[k].time}`).join(" · ");
}

/** Turns on each reminder at its default time, every day. Stops at the first error. */
export async function applyPreset(kinds: ReminderKindId[]): Promise<{ ok: true; note?: string } | { ok: false; message: string }> {
  const done: string[] = [];
  for (const kind of kinds) {
    const r = await api(`/api/reminders/${kind}`, z.object({ ok: z.literal(true) }).loose(), {
      method: "PUT",
      body: { enabled: true, time: reminderDefaults[kind].time, days: EVERY_DAY, label: null },
    });
    if (!r.ok) {
      // The free plan has one reminder: keep what fitted and say so.
      if (done.length > 0) return { ok: true, note: `${done.join(" and ")} is on. The free plan has one call time; Plus has all of them.` };
      return { ok: false, message: `${reminderDefaults[kind].label}: ${r.message}` };
    }
    done.push(reminderDefaults[kind].label);
  }
  return { ok: true };
}
