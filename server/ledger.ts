import { randomUUID } from "node:crypto";
import { db, schema } from "./db/client";
import { addCredits } from "./guard/credits";
import { istDate } from "./redis";

export type SpendKind = "call" | "demo" | "bahana" | "consent" | "clone" | "preview" | "notes" | "photo" | "sunday" | "prompts" | "voice_note";

/** Records real spend in the Postgres ledger and the fast Redis daily total. Never throws. */
export async function spend(kind: SpendKind, costInr: number, usage: Record<string, number> = {}, userId: string | null = null): Promise<void> {
  if (!(costInr > 0)) return;
  await Promise.allSettled([
    addCredits(costInr),
    db()
      .insert(schema.ledger)
      .values({ id: randomUUID(), day: istDate(), userId, kind, costInr: costInr.toFixed(4), usage }),
  ]).then((rs) => {
    for (const r of rs) if (r.status === "rejected") console.error(`[ledger] ${String(r.reason).slice(0, 120)}`);
  });
}

/** Records an error for the admin page. Kind and short message only; never personal data. */
export async function logError(kind: string, message: string): Promise<void> {
  console.error(`[${kind}] ${message.slice(0, 200)}`);
  try {
    await db().insert(schema.appError).values({ id: randomUUID(), day: istDate(), kind, message: message.slice(0, 300) });
  } catch {
    // The admin log must never break a request.
  }
}
