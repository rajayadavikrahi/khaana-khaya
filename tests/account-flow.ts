/**
 * bun run test:account-flow [base-url]
 * Reminders (schedule, fire once, Later, quiet hours), home, settings, Sunday
 * note, export, and full account deletion, against the real API and database.
 */
import { eq } from "drizzle-orm";
import { db, schema } from "../server/db/client";
import { fire } from "../server/reminders/engine";
import { createTestUser } from "./lib/test-user";

const base = process.argv[2] ?? "http://localhost:5173";
const origin = new URL(base).origin;
let failed = false;
const check = (ok: boolean, label: string, extra?: unknown) => {
  console.log(`${ok ? "✅" : "❌"} ${label}${extra === undefined ? "" : ` ${JSON.stringify(extra).slice(0, 160)}`}`);
  if (!ok) failed = true;
};

const u = await createTestUser({ firstName: "Rohan", plus: true });
const headers = { cookie: u.cookie, origin, "content-type": "application/json" };
const call = async (method: string, path: string, body?: unknown) => {
  const r = await fetch(`${base}${path}`, { method, headers, ...(body === undefined ? {} : { body: JSON.stringify(body) }) });
  const type = r.headers.get("content-type") ?? "";
  return { status: r.status, json: (type.includes("json") ? await r.json() : {}) as Record<string, unknown>, headers: r.headers };
};

try {
  // Reminders
  const list = await call("GET", "/api/reminders");
  check(list.status === 200 && Array.isArray(list.json.reminders) && (list.json.reminders as unknown[]).length === 6, "six reminder kinds listed");
  const inQuiet = await call("PUT", "/api/reminders/sleep", { enabled: true, time: "23:30", days: 127 });
  check(inQuiet.status === 400, "a reminder inside quiet hours is refused", inQuiet.json.message);
  const lunch = await call("PUT", "/api/reminders/lunch", { enabled: true, time: "13:30", days: 127 });
  check(lunch.status === 200 && typeof lunch.json.nextRunAt === "string", "lunch reminder scheduled", lunch.json.nextRunAt);
  const med = await call("PUT", "/api/reminders/medicine", { enabled: true, time: "21:00", days: 0b0111110, label: "Vitamin D" });
  check(med.status === 200, "medicine reminder with a name, weekdays only");

  const [r] = await db().select().from(schema.reminder).where(eq(schema.reminder.userId, u.id));
  const lunchRow = (await db().select().from(schema.reminder).where(eq(schema.reminder.userId, u.id))).find((x) => x.kind === "lunch") ?? r;
  if (lunchRow?.nextRunAt) {
    const first = await fire({ reminderId: lunchRow.id, runAt: lunchRow.nextRunAt.toISOString() });
    const again = await fire({ reminderId: lunchRow.id, runAt: lunchRow.nextRunAt.toISOString() });
    check(first === "no_devices" || first === "rang" || first === "quiet", "occurrence fires", first);
    check(again === "duplicate" || again === "stale", "the same occurrence never rings twice", again);
    const stale = await fire({ reminderId: lunchRow.id, runAt: new Date(0).toISOString() });
    check(stale === "stale", "an old message for a changed time is ignored", stale);
    const later = await call("POST", `/api/reminders/${lunchRow.id}/later`, {});
    check(later.status === 200 || later.status === 409, "Later accepted (or refused for quiet hours)", later.json);
  }

  // Home, settings
  const home = await call("GET", "/api/account/home");
  check(home.status === 200 && "streak" in home.json && "checklist" in home.json, "home summary", { next: home.json.nextCall, streak: home.json.streak });
  const bad = await call("PUT", "/api/account/settings", { firstName: "Rohan", addressAs: "son", language: "ta", dodgeAlertAgreed: true, userPhone: null, mummyPhone: null });
  check(bad.status === 400, "a language that isn't live is refused");
  const set = await call("PUT", "/api/account/settings", { firstName: "Rohan", addressAs: "son", language: "mr", dodgeAlertAgreed: true, userPhone: "+91 98765 43210", mummyPhone: "+91 91234 56789" });
  check(set.status === 200, "settings saved (Marathi)");

  // Sunday note: a Plus feature. Nothing true to say without calls; a real week gives a note.
  const freeUser = await createTestUser({ firstName: "Free" });
  const freeNote = await fetch(`${base}/api/account/sunday/draft`, { method: "POST", headers: { cookie: freeUser.cookie, origin: base, "content-type": "application/json" }, body: "{}" });
  check(freeNote.status === 402, "the Sunday note needs Plus");
  await freeUser.remove();
  const empty = await call("POST", "/api/account/sunday/draft", {});
  check(empty.status === 409, "no Sunday note without answered calls", empty.json.message);
  for (const [i, res] of (["done", "done", "dodging"] as const).entries()) {
    await db().insert(schema.call).values({ id: crypto.randomUUID(), userId: u.id, mode: "scheduled", language: "hi", voiceKind: "stock", reminderKind: "lunch", result: res, dodged: res === "dodging", endReason: "hangup", startedAt: new Date(Date.now() - i * 86_400_000) });
  }
  const draft = await call("POST", "/api/account/sunday/draft", {});
  const text = (draft.json.note as { text?: string } | undefined)?.text ?? "";
  check(draft.status === 200 && text.length > 20, "Sunday note drafted from results only", text.slice(0, 80));

  // Export
  const exp = await call("GET", "/api/account/export");
  check(exp.status === 200 && (exp.headers.get("content-disposition") ?? "").includes("attachment"), "export downloads as a file");

  // Ownership: someone else can't read or delete this user's call.
  const other = await createTestUser({ firstName: "Other" });
  const [c] = await db().insert(schema.call).values({ id: crypto.randomUUID(), userId: u.id, mode: "now", language: "hi", voiceKind: "stock" }).returning();
  const steal = await fetch(`${base}/api/calls/${c?.id}`, { headers: { cookie: other.cookie } });
  check(steal.status === 404, "another user can't read this call");
  const stealDel = await fetch(`${base}/api/calls/${c?.id}`, { method: "DELETE", headers: { cookie: other.cookie, origin } });
  check(stealDel.status === 404, "another user can't delete this call");
  await other.remove();

  // CSRF: a write from another origin is refused.
  const csrf = await fetch(`${base}/api/account/settings`, { method: "PUT", headers: { ...headers, origin: "https://evil.example" }, body: "{}" });
  check(csrf.status === 403, "writes from another site are refused");

  // Delete account
  const noConfirm = await call("POST", "/api/account/delete", {});
  check(noConfirm.status === 400, "delete needs DELETE typed");
  const del = await call("POST", "/api/account/delete", { confirm: "DELETE" });
  check(del.status === 200, "account deleted");
  const left = await db().select().from(schema.reminder).where(eq(schema.reminder.userId, u.id));
  const leftCalls = await db().select().from(schema.call).where(eq(schema.call.userId, u.id));
  const leftUser = await db().select().from(schema.user).where(eq(schema.user.id, u.id));
  check(left.length === 0 && leftCalls.length === 0 && leftUser.length === 0, "no rows left for the user");
} finally {
  await u.remove();
}
process.exit(failed ? 1 : 0);
