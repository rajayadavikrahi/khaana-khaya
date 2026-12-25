/** bun run make:icons — renders the thali brand mark into PWA icons in public/icons/. */
import { mkdir } from "node:fs/promises";
import { chromium } from "@playwright/test";

const mark = (fg: boolean) => `
<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 32 32" width="100%" height="100%">
  <circle cx="16" cy="16" r="15" fill="${fg ? "#E6E8EB" : "none"}" stroke="${fg ? "#9AA0A8" : "#fff"}" stroke-width="${fg ? 1 : 2}"/>
  ${fg ? '<circle cx="16" cy="16" r="11" fill="#F4F5F6" stroke="#B9BEC5"/>' : ""}
  <path d="M13.9 18.2 22.6 9.4 18.1 20.3Z" fill="${fg ? "#111214" : "#fff"}"/>
  <circle cx="16" cy="19" r="3" fill="${fg ? "#F5B400" : "#fff"}" stroke="${fg ? "#111214" : "none"}"/>
</svg>`;

const out = new URL("../public/icons/", import.meta.url).pathname;
await mkdir(out, { recursive: true });
const browser = await chromium.launch();
const page = await browser.newPage();
const shots: [string, number, string, number, boolean][] = [
  ["icon-192.png", 192, "#111214", 0.78, true],
  ["icon-512.png", 512, "#111214", 0.78, true],
  ["maskable-512.png", 512, "#111214", 0.6, true],
  ["apple-touch-icon.png", 180, "#111214", 0.74, true],
  ["badge-96.png", 96, "transparent", 0.9, false],
];
for (const [name, size, bg, scale, fg] of shots) {
  await page.setViewportSize({ width: size, height: size });
  await page.setContent(
    `<body style="margin:0;background:${bg};display:grid;place-items:center;width:${size}px;height:${size}px"><div style="width:${Math.round(size * scale)}px;height:${Math.round(size * scale)}px">${mark(fg)}</div></body>`,
  );
  await page.screenshot({ path: `${out}${name}`, omitBackground: bg === "transparent" });
  console.log(`✅ ${name}`);
}
await browser.close();
