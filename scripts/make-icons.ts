/** bun run make:icons — renders the brand mark into the favicon and PWA icons. */
import { mkdir } from "node:fs/promises";
import { chromium } from "@playwright/test";
import { brand, brandSvg } from "../shared/brand";

const pub = new URL("../public/", import.meta.url).pathname;
const out = `${pub}icons/`;
await mkdir(out, { recursive: true });
await Bun.write(`${pub}favicon.svg`, brandSvg({ size: 64 }));
console.log("✅ favicon.svg");

const browser = await chromium.launch();
const page = await browser.newPage();
// [file, size, page background, mark scale, svg]
const shots: [string, number, string, number, string][] = [
  ["icon-192.png", 192, "transparent", 1, brandSvg()],
  ["icon-512.png", 512, "transparent", 1, brandSvg()],
  // Maskable: full-bleed orange, mark inside the safe zone.
  ["maskable-512.png", 512, brand.orange, 0.62, brandSvg({ shape: "none" })],
  // iOS rounds the corners itself.
  ["apple-touch-icon.png", 180, brand.orange, 0.86, brandSvg({ shape: "none" })],
  // Android status-bar badge: white silhouette only.
  ["badge-96.png", 96, "transparent", 0.92, brandSvg({ shape: "none", fg: "#ffffff" })],
];
for (const [name, size, bg, scale, svg] of shots) {
  await page.setViewportSize({ width: size, height: size });
  await page.setContent(
    `<body style="margin:0;background:${bg};display:grid;place-items:center;width:${size}px;height:${size}px"><div style="width:${Math.round(size * scale)}px;height:${Math.round(size * scale)}px">${svg}</div></body>`,
  );
  await page.screenshot({ path: `${out}${name}`, omitBackground: bg === "transparent" });
  console.log(`✅ ${name}`);
}
await browser.close();
