/**
 * bun run vercel:env [production-url]
 *
 * Copies .env to the linked Vercel project (production and preview) through
 * stdin, so values never appear in logs, arguments or this terminal.
 * APP_URL is replaced by the production URL. Prints names only.
 */
import { readValues } from "./lib/dotenv-file";

const prodUrl = (process.argv[2] ?? "https://khaana-khaya.vercel.app").replace(/\/+$/, "");
const values = readValues(await Bun.file(new URL("../.env", import.meta.url).pathname).text());
values.set("APP_URL", prodUrl);

const notSecret = new Set(["APP_URL", "VAPID_SUBJECT", "VAPID_PUBLIC_KEY", "DAILY_CREDIT_CAP", "MAX_CALLS_PER_USER_PER_DAY", "MAX_CONCURRENT_CALLS", "QSTASH_URL", "ADMIN_EMAILS"]);

for (const env of ["production", "preview"] as const) {
  for (const [name, value] of values) {
    if (!value) continue;
    const args = ["vercel@latest", "env", "add", name, env, "--force", "--yes", notSecret.has(name) ? "--no-sensitive" : "--sensitive"];
    const proc = Bun.spawn(["npx", "-y", ...args], { stdin: new Blob([value]), stdout: "pipe", stderr: "pipe" });
    const code = await proc.exited;
    const err = code === 0 ? "" : (await new Response(proc.stderr).text()).split("\n").find((l) => /error/i.test(l)) ?? "failed";
    console.log(`${code === 0 ? "✅" : "❌"} ${env.padEnd(10)} ${name}${code === 0 ? "" : `  ${err.replace(/[A-Za-z0-9_\-+/=]{24,}/g, "…")}`}`);
  }
}
