import { eq } from "drizzle-orm";
import { createMiddleware } from "hono/factory";
import { sessionUser, type SessionUser } from "../auth";
import { db, schema } from "../db/client";

export type UserVars = { Variables: { user: SessionUser } };

/** 401 unless signed in. */
export const requireUser = createMiddleware<UserVars>(async (c, next) => {
  const u = await sessionUser(c.req.raw.headers);
  if (!u) return c.json({ error: "signed_out", message: "Please sign in again." }, 401);
  c.set("user", u);
  await next();
});

/** 403 until the user has confirmed they are 18 or older. Use after requireUser. */
export const requireAdult = createMiddleware<UserVars>(async (c, next) => {
  const u = c.get("user");
  const [p] = await db().select({ at: schema.profile.adultConfirmedAt }).from(schema.profile).where(eq(schema.profile.userId, u.id)).limit(1);
  if (!p?.at) return c.json({ error: "adult_required", message: "Confirm you are 18 or older to continue." }, 403);
  await next();
});
