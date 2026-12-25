import { createHash, randomBytes, randomUUID } from "node:crypto";
import { eq } from "drizzle-orm";
import { limits } from "../../config/limits";
import { db, schema } from "../db/client";
import { env } from "../env";

export function hashToken(token: string): string {
  return createHash("sha256").update(token).digest("hex");
}

/** Creates or replaces the user's private Mummy link. The old link stops working. */
export async function createMummyLink(userId: string, language: string): Promise<{ url: string; expiresAt: Date }> {
  const token = randomBytes(24).toString("base64url");
  const expiresAt = new Date(Date.now() + limits.setupLink.ttlHours * 3600_000);
  const existing = await db().select({ id: schema.mummy.id }).from(schema.mummy).where(eq(schema.mummy.userId, userId)).limit(1);
  if (existing[0]) {
    await db()
      .update(schema.mummy)
      .set({ linkTokenHash: hashToken(token), linkExpiresAt: expiresAt, language, updatedAt: new Date() })
      .where(eq(schema.mummy.userId, userId));
  } else {
    await db().insert(schema.mummy).values({ id: randomUUID(), userId, linkTokenHash: hashToken(token), linkExpiresAt: expiresAt, language });
  }
  return { url: `${env("app").APP_URL}/m/${token}`, expiresAt };
}

export type MummyRow = typeof schema.mummy.$inferSelect;

/** Finds Mummy by link token. Expired only while setup hasn't started a voice; after that it's her manage link. */
export async function findMummyByToken(token: string): Promise<{ row: MummyRow; expired: boolean } | null> {
  if (!/^[A-Za-z0-9_-]{20,64}$/.test(token)) return null;
  const [row] = await db().select().from(schema.mummy).where(eq(schema.mummy.linkTokenHash, hashToken(token))).limit(1);
  if (!row) return null;
  const setupDone = row.voiceKind !== "none" || row.notesConfirmedAt !== null;
  return { row, expired: !setupDone && row.linkExpiresAt.getTime() < Date.now() };
}
