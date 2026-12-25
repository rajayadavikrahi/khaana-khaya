import { Hono } from "hono";
import { bahanaRoutes } from "./routes/bahana";
import { callRoutes } from "./routes/call";
import { spikeRoutes } from "./routes/spike";
import { MissingEnvError, envGroups, groupReady, type EnvGroup } from "./env";

const isProduction = process.env.NODE_ENV === "production" || process.env.VERCEL_ENV === "production";

export const app = new Hono().basePath("/api");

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

app.get("/health", (c) => {
  const services = Object.fromEntries(
    (Object.keys(envGroups) as EnvGroup[]).map((g) => [g, groupReady(g) ? "configured" : "not_configured"]),
  );
  return c.json({ ok: true, services });
});

app.route("/spike", spikeRoutes);
app.route("/call", callRoutes);
app.route("/bahana", bahanaRoutes);

app.notFound((c) => c.json({ error: "not_found" }, 404));
