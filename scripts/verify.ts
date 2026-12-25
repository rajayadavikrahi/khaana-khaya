/**
 * bun run verify [--no-browser]
 * Types, lint, unit tests, production build, then browser tests with a fake
 * microphone (demo call and a signed-in call) and screenshots with an
 * overflow check. Starts the dev server if one isn't running. The browser
 * calls use real Sarvam services (about ₹1.5 per run).
 */
import { $ } from "bun";

const browser = !process.argv.includes("--no-browser");
const base = "http://localhost:5173";
const results: { step: string; ok: boolean; seconds: number }[] = [];

async function step(name: string, fn: () => Promise<unknown>): Promise<boolean> {
  const t = performance.now();
  process.stdout.write(`▶ ${name}… `);
  try {
    await fn();
    const s = (performance.now() - t) / 1000;
    results.push({ step: name, ok: true, seconds: s });
    console.log(`✅ ${s.toFixed(1)}s`);
    return true;
  } catch (err) {
    const s = (performance.now() - t) / 1000;
    results.push({ step: name, ok: false, seconds: s });
    console.log(`❌ ${s.toFixed(1)}s`);
    const out = err && typeof err === "object" && "stdout" in err ? String((err as { stdout: unknown }).stdout) + String((err as { stderr?: unknown }).stderr ?? "") : String(err);
    console.log(out.split("\n").slice(-25).join("\n"));
    return false;
  }
}

await step("typecheck", () => $`bunx tsc -b`.quiet());
await step("lint", () => $`bunx oxlint`.quiet());
await step("unit tests", async () => {
  const r = await $`bun test 2>&1`.quiet().nothrow();
  const out = r.stdout.toString();
  const pass = /(\d+) pass/.exec(out)?.[1];
  const fail = /(\d+) fail/.exec(out)?.[1];
  process.stdout.write(`(${pass ?? "?"} pass, ${fail ?? "?"} fail) `);
  if (r.exitCode !== 0 || !pass || Number(fail) > 0) throw new Error(out);
});
await step("production build", () => $`bunx vite build`.quiet());

if (browser) {
  let started: ReturnType<typeof Bun.spawn> | null = null;
  const up = async () => (await fetch(`${base}/api/health`).catch(() => null))?.ok === true;
  if (!(await up())) {
    started = Bun.spawn(["bun", "run", "dev"], { stdout: "ignore", stderr: "ignore" });
    for (let i = 0; i < 60 && !(await up()); i++) await Bun.sleep(500);
  }
  await step("browser: demo call with fake mic", () => $`bun tests/browser-call.ts ${base}`.quiet());
  await step("browser: signed-in call with fake mic", () => $`bun tests/browser-call.ts ${base} --user`.quiet());
  await step("browser: screenshots, no overflow", () => $`bun tests/screens.ts ${base}`.quiet());
  await step("browser: app pages, no overflow", () => $`bun tests/app-screens.ts ${base}`.quiet());
  started?.kill();
}

const failed = results.filter((r) => !r.ok);
console.log(`\n${failed.length === 0 ? "✅ All passed" : `❌ ${failed.length} failed: ${failed.map((f) => f.step).join(", ")}`}`);
process.exit(failed.length ? 1 : 0);
