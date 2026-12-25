import { limits } from "../../config/limits";

/**
 * Dodges are counted in code, never by the AI.
 * A call counts as one dodge if any answer scored as an excuse (or was marked
 * dodging) and no plate photo of real food cleared it. Gentle mode never counts.
 */
export const excuseThreshold = 0.7;

export type AnswerScore = { excuse: number; status: "done" | "will_do" | "not_done" | "dodging" | "unclear" };

export function callWasDodge(answers: AnswerScore[], opts: { gentle: boolean; foodPhotoVerified: boolean }): boolean {
  if (opts.gentle || opts.foodPhotoVerified) return false;
  return answers.some((a) => a.status === "dodging" || a.excuse >= excuseThreshold);
}

/** The best thing the call established, for history and the daily checklist. */
export function callResult(answers: AnswerScore[], opts: { gentle: boolean; foodPhotoVerified: boolean }): AnswerScore["status"] | "gentle" | null {
  if (opts.gentle) return "gentle";
  if (opts.foodPhotoVerified) return "done";
  const order: AnswerScore["status"][] = ["done", "will_do", "not_done", "dodging", "unclear"];
  const honest = answers.filter((a) => a.excuse < excuseThreshold && a.status !== "dodging");
  for (const s of order) if (honest.some((a) => a.status === s)) return s;
  return answers.length ? "dodging" : null;
}

/** Alert exactly once, on the day's third dodge, and only if both people agreed. */
export function shouldAlertMummy(opts: { dodgesToday: number; alreadySentToday: boolean; userAgreed: boolean; mummyAgreed: boolean }): boolean {
  return opts.userAgreed && opts.mummyAgreed && !opts.alreadySentToday && opts.dodgesToday >= limits.dodges.perDayBeforeAlert;
}
