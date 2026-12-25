import { Hono } from "hono";
import { secureHeaders } from "hono/secure-headers";
import { ipRateLimit } from "./guard/ip-limit";
import { auth } from "./auth";
import { accountRoutes } from "./routes/account";
import { adminRoutes, healthRoutes } from "./routes/admin";
import { bahanaRoutes } from "./routes/bahana";
import { jobRoutes } from "./routes/jobs";
import { meRoutes } from "./routes/me";
import { pushRoutes } from "./routes/push";
import { billingRoutes } from "./routes/billing";
import { phoneRoutes } from "./routes/phone";
import { heedeo } from "./guard/trial";
import { voiceNoteRoutes } from "./routes/voicenote";
import { remindersRoutes } from "./routes/reminders";
import { mummyLinkRoutes } from "./routes/mummy-link";
import { callRoutes } from "./routes/call";
import { callsRoutes } from "./routes/calls";
import { spikeRoutes } from "./routes/spike";
import { MissingEnvError } from "./env";

const isProduction = process.env.NODE_ENV === "production" || process.env.VERCEL_ENV === "production";

export const app = new Hono().basePath("/api");

app.use(
  "*",
  secureHeaders({
    contentSecurityPolicy: { defaultSrc: ["'none'"], frameAncestors: ["'none'"] },
    strictTransportSecurity: "max-age=63072000; includeSubDomains",
    referrerPolicy: "strict-origin-when-cross-origin",
    xFrameOptions: "DENY",
    crossOriginResourcePolicy: "same-origin",
  }),
);
app.use("*", ipRateLimit);

app.onError((err, c) => {
  if (err instanceof MissingEnvError) {
    // Names of variables only, never values.
    console.error(`[env] ${err.message}`);
    return c.json(
      {
        error: "not_configured",
        message: isProduction ? "This part of Khaana Khaya is not set up yet." : err.message,
      },
      503,
    );
  }
  console.error(`[api] ${err.name}: ${err.message}`);
  return c.json({ error: "server_error", message: "Something went wrong on our side. Please try again." }, 500);
});

app.route("/", healthRoutes);
app.route("/admin", adminRoutes);

// Step 2 diagnostics: off in production (an open socket with no login has no business there).
if (!isProduction) app.route("/spike", spikeRoutes);
app.route("/call", callRoutes);
app.route("/bahana", bahanaRoutes);
app.route("/me", meRoutes);
app.route("/account", accountRoutes);
app.route("/calls", callsRoutes);
app.route("/m", mummyLinkRoutes);

app.on(["GET", "POST"], "/auth/*", (c) => auth().handler(c.req.raw));

app.route("/push", pushRoutes);
app.route("/reminders", remindersRoutes);
app.route("/billing", billingRoutes);
app.route("/voicenote", voiceNoteRoutes);
app.route("/phone", phoneRoutes);
// Heedeo's browser script loads through our own origin, so the site's CSP stays 'self'.
app.all("/hd/*", async (c) => {
  const h = heedeo();
  if (!h) return c.json({ error: "not_configured" }, 404);
  return h.proxy(c.req.raw);
});
app.route("/", jobRoutes);

app.notFound((c) => c.json({ error: "not_found" }, 404));
