/**
 * bun run reminders:fire <reminderId>
 * Local stand-in for QStash (which can't reach localhost): fires one reminder's
 * current occurrence through the same code path, then prints the outcome.
 */
import { eq } from "drizzle-orm";
import { db, schema } from "../server/db/client";
import { fire } from "../server/reminders/engine";

const id = process.argv[2];
if (!id) {
  console.error("Usage: bun run reminders:fire <reminderId>");
  process.exit(1);
}
const [r] = await db().select().from(schema.reminder).where(eq(schema.reminder.id, id)).limit(1);
if (!r?.nextRunAt) {
  console.error("Reminder not found or not scheduled.");
  process.exit(1);
}
console.log(`first:  ${await fire({ reminderId: r.id, runAt: r.nextRunAt.toISOString() })}`);
console.log(`again:  ${await fire({ reminderId: r.id, runAt: r.nextRunAt.toISOString() })}  (must not ring twice)`);
