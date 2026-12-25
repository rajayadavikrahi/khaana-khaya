/**
 * Throwaway signed-in users for tests: a real Better Auth session row plus the
 * signed session cookie, so signed-in API routes can be tested without Google.
 */
import { createHmac, randomBytes, randomUUID } from "node:crypto";
import { eq } from "drizzle-orm";
import { db, schema } from "../../server/db/client";
import { env } from "../../server/env";

export type TestUser = { id: string; cookie: string; remove: () => Promise<void> };

export async function createTestUser(opts: { adult?: boolean; firstName?: string; base?: string; plus?: boolean } = {}): Promise<TestUser> {
  const id = `test-${randomUUID()}`;
  await db().insert(schema.user).values({ id, name: `${opts.firstName ?? "Rohan"} Test`, email: `${id}@example.invalid`, emailVerified: true });
  if (opts.adult !== false) await db().insert(schema.profile).values({ userId: id, adultConfirmedAt: new Date(), firstName: opts.firstName ?? "Rohan" });
  // A Plus test user has a local subscription row only; nothing is sent to Dodo.
  if (opts.plus) await db().insert(schema.subscription).values({ userId: id, dodoSubscriptionId: `test_sub_${id}`, dodoCustomerId: `test_cus_${id}`, productId: "test_product", region: "in", interval: "month", status: "active" });
  const token = randomBytes(24).toString("base64url");
  await db().insert(schema.session).values({ id: randomUUID(), token, userId: id, expiresAt: new Date(Date.now() + 3600_000) });
  const sig = createHmac("sha256", env("auth").BETTER_AUTH_SECRET).update(token).digest("base64");
  const secure = (opts.base ?? process.argv.find((a) => a.startsWith("http")) ?? env("app").APP_URL).startsWith("https://");
  const name = `${secure ? "__Secure-" : ""}better-auth.session_token`;
  return {
    id,
    cookie: `${name}=${encodeURIComponent(`${token}.${sig}`)}`,
    remove: async () => {
      await db().delete(schema.user).where(eq(schema.user.id, id));
    },
  };
}
