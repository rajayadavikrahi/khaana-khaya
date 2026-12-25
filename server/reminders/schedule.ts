/**
 * Reminder times are wall-clock "HH:MM" in the user's time zone. These pure
 * functions turn them into UTC instants without a date library.
 */

type Parts = { y: number; m: number; d: number; hh: number; mm: number; weekday: number };

const weekdayIndex: Record<string, number> = { Sun: 0, Mon: 1, Tue: 2, Wed: 3, Thu: 4, Fri: 5, Sat: 6 };

export function localParts(at: Date, timeZone: string): Parts {
  const f = new Intl.DateTimeFormat("en-US", {
    timeZone,
    hourCycle: "h23",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    weekday: "short",
  });
  const p = Object.fromEntries(f.formatToParts(at).map((x) => [x.type, x.value]));
  return { y: Number(p.year), m: Number(p.month), d: Number(p.day), hh: Number(p.hour), mm: Number(p.minute), weekday: weekdayIndex[p.weekday ?? "Sun"] ?? 0 };
}

/** The UTC instant when the clock in `timeZone` shows this date and time. Handles DST shifts. */
export function zonedTime(y: number, m: number, d: number, hh: number, mm: number, timeZone: string): Date {
  const wanted = Date.UTC(y, m - 1, d, hh, mm);
  let guess = wanted;
  for (let i = 0; i < 3; i++) {
    const p = localParts(new Date(guess), timeZone);
    const shown = Date.UTC(p.y, p.m - 1, p.d, p.hh, p.mm);
    const diff = wanted - shown;
    if (diff === 0) break;
    guess += diff;
  }
  return new Date(guess);
}

export function parseHHMM(s: string): { hh: number; mm: number } | null {
  const m = /^([01]\d|2[0-3]):([0-5]\d)$/.exec(s);
  return m ? { hh: Number(m[1]), mm: Number(m[2]) } : null;
}

/** True if "HH:MM" falls inside quiet hours, which may wrap past midnight (23:00–07:00). */
export function inQuietHours(hh: number, mm: number, quietStart: string, quietEnd: string): boolean {
  const s = parseHHMM(quietStart);
  const e = parseHHMM(quietEnd);
  if (!s || !e) return false;
  const t = hh * 60 + mm;
  const a = s.hh * 60 + s.mm;
  const b = e.hh * 60 + e.mm;
  if (a === b) return false;
  return a < b ? t >= a && t < b : t >= a || t < b;
}

/**
 * The next time this reminder should ring strictly after `after`, on an
 * allowed weekday (bit 0 = Sunday) and outside quiet hours. Null if none in 8 days.
 */
export function nextRun(opts: { time: string; days: number; timeZone: string; quietStart: string; quietEnd: string; after: Date }): Date | null {
  const t = parseHHMM(opts.time);
  if (!t || opts.days <= 0) return null;
  if (inQuietHours(t.hh, t.mm, opts.quietStart, opts.quietEnd)) return null;
  const today = localParts(opts.after, opts.timeZone);
  for (let i = 0; i <= 8; i++) {
    // Walk calendar days in the user's zone via a UTC noon anchor.
    const anchor = new Date(Date.UTC(today.y, today.m - 1, today.d + i, 12));
    const y = anchor.getUTCFullYear();
    const m = anchor.getUTCMonth() + 1;
    const d = anchor.getUTCDate();
    const weekday = anchor.getUTCDay();
    if ((opts.days & (1 << weekday)) === 0) continue;
    const at = zonedTime(y, m, d, t.hh, t.mm, opts.timeZone);
    if (at.getTime() > opts.after.getTime()) return at;
  }
  return null;
}

/** "Later": ring again in `minutes`, unless that lands in quiet hours. */
export function snoozeUntil(opts: { now: Date; minutes: number; timeZone: string; quietStart: string; quietEnd: string }): Date | null {
  const at = new Date(opts.now.getTime() + opts.minutes * 60_000);
  const p = localParts(at, opts.timeZone);
  return inQuietHours(p.hh, p.mm, opts.quietStart, opts.quietEnd) ? null : at;
}

export const allDays = 0b1111111;
