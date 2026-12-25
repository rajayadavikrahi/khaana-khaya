import { bootStartedAt } from "../server/boot-log";
import { websocket } from "@hono/bun";
import { app } from "../server/app";
import { envProblems, optionalEnv } from "../server/env";

const problems = envProblems();
if (problems.length > 0) {
  console.warn(
    `[env] Not set yet: ${problems.map((p) => p.name).join(", ")}.\n` +
      `[env] The server still starts; features that need these return a clear error. See .env.example.`,
  );
}

// On Vercel the port is ignored; locally Vite proxies /api to this port.
const server = Bun.serve({
  port: optionalEnv().port,
  fetch: app.fetch,
  websocket,
});

console.log(`[api] listening on ${server.url.toString()} after ${Math.round(performance.now() - bootStartedAt)} ms`);
