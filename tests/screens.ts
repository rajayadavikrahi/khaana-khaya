/**
 * bun run screens [base-url]
 * Full-page screenshots at 360, 768 and 1440 px in light and dark mode, plus a
 * horizontal overflow check. Output: spike-output/screens/ (git-ignored).
 */
import { mkdir } from "node:fs/promises";
import { chromium } from "@playwright/test";

const base = process.argv[2] ?? "http://localhost:5173";
const out = new URL("../spike-output/screens/", import.meta.url).pathname;
await mkdir(out, { recursive: true });

const browser = await chromium.launch();
let problems = 0;
for (const width of [360, 768, 1440]) {
  for (const scheme of ["light", "dark"] as const) {
    const page = await browser.newPage({ viewport: { width, height: 900 }, colorScheme: scheme, deviceScaleFactor: 1 });
    await page.goto(base, { waitUntil: "networkidle" });
    await page.evaluate(() => document.fonts.ready);
    const overflow = await page.evaluate(() => {
      const docW = document.documentElement.clientWidth;
      const wide = [...document.querySelectorAll<HTMLElement>("body *")]
        .filter((el) => {
          const r = el.getBoundingClientRect();
          return r.width > 0 && (r.right > docW + 1 || r.left < -1);
        })
        .filter((el) => !el.closest("[aria-hidden='true']"))
        .slice(0, 5)
        .map((el) => `${el.tagName.toLowerCase()}.${(el.className || "").toString().slice(0, 60)}`);
      return { scrollW: document.documentElement.scrollWidth, docW, wide };
    });
    const file = `${out}${width}-${scheme}.png`;
    await page.screenshot({ path: file, fullPage: true });
    const bad = overflow.scrollW > overflow.docW || overflow.wide.length > 0;
    if (bad) problems += 1;
    console.log(`${bad ? "❌" : "✅"} ${String(width).padStart(4)} ${scheme.padEnd(5)} scrollWidth ${overflow.scrollW} / ${overflow.docW}${overflow.wide.length ? `  wide: ${overflow.wide.join(" | ")}` : ""}`);
    await page.close();
  }
}
await browser.close();
console.log(problems ? `\n${problems} view(s) overflow` : "\nNo horizontal overflow");
process.exit(problems ? 1 : 0);
