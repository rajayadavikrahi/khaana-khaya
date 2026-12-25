// Vercel's file tracing misses @better-auth/telemetry (its exports list an unpublished dev-source path),
// so vercel.json includes node_modules/@better-auth/** in the function.
import { betterAuth } from "better-auth";
import { drizzleAdapter } from "better-auth/adapters/drizzle";
import { db, schema } from "./db/client";
import { env } from "./env";
import { allowedOrigins } from "./guard/request";

function make() {
  const a = env("auth");
  const g = env("google");
  return betterAuth({
    appName: "Khaana Khaya",
    baseURL: a.APP_URL,
    basePath: "/api/auth",
    secret: a.BETTER_AUTH_SECRET,
    database: drizzleAdapter(db(), {
      provider: "pg",
      schema: { user: schema.user, session: schema.session, account: schema.account, verification: schema.verification },
    }),
    socialProviders: {
      google: { clientId: g.GOOGLE_CLIENT_ID, clientSecret: g.GOOGLE_CLIENT_SECRET, prompt: "select_account" },
    },
    trustedOrigins: [...allowedOrigins()],
    session: { cookieCache: { enabled: true, maxAge: 5 * 60 } },
    advanced: {
      useSecureCookies: a.APP_URL.startsWith("https://"),
      defaultCookieAttributes: { httpOnly: true, sameSite: "lax" },
      ipAddress: { ipAddressHeaders: ["x-real-ip", "x-forwarded-for"] },
    },
  });
}

let cached: ReturnType<typeof make> | null = null;

/** Throws MissingEnvError if Google, database or auth settings are missing. */
export function auth() {
  cached ??= make();
  return cached;
}

export type SessionUser = { id: string; email: string; name: string; image: string | null };

export async function sessionUser(headers: Headers): Promise<SessionUser | null> {
  const s = await auth().api.getSession({ headers });
  if (!s) return null;
  return { id: s.user.id, email: s.user.email, name: s.user.name, image: s.user.image ?? null };
}
