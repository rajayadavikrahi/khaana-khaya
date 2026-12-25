/** bun run app-screens [base-url]: screenshots of the signed-in pages at 360 px for a throwaway user. */
import { mkdir } from "node:fs/promises";
import { chromium } from "@playwright/test";
import { createTestUser } from "./lib/test-user";

const base = process.argv[2] ?? "http://localhost:5173";
const out = new URL("../spike-output/screens/", import.meta.url).pathname;
await mkdir(out, { recursive: true });
const u = await createTestUser({ firstName: "Rohan" });
const browser = await chromium.launch();
let overflow = 0;
try {
  for (const scheme of ["light", "dark"] as const) {
    const ctx = await browser.newContext({ viewport: { width: 360, height: 800 }, colorScheme: scheme });
    const [name, value] = u.cookie.split("=") as [string, string];
    await ctx.addCookies([{ name, value, url: base }]);
    const page = await ctx.newPage();
    for (const path of ["/app", "/app/reminders", "/app/settings", "/app/history", "/app/mummy"]) {
      await page.goto(`${base}${path}`, { waitUntil: "networkidle" });
      const w = await page.evaluate(() => document.documentElement.scrollWidth);
      if (w > 360) overflow += 1;
      const file = `${out}app${path.replace(/\//g, "-")}-${scheme}.png`;
      await page.screenshot({ path: file, fullPage: true });
      console.log(`${w > 360 ? "❌" : "✅"} ${path} ${scheme} (${w}px)`);
    }
    await ctx.close();
  }
} finally {
  await browser.close();
  await u.remove();
}
process.exit(overflow ? 1 : 0);
