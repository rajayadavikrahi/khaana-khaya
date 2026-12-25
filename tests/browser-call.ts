/**
 * bun run test:browser-call [base-url] [--lang hi|en]
 *
 * Answers the hero phone in headless Chromium with a fake microphone that plays
 * the caller lines from spike-output/fake-mic/ (made by `bun run test:call`).
 * Checks that Mummy speaks, hears the caller, replies, and that hang-up works.
 */
import { mkdir } from "node:fs/promises";
import { chromium } from "@playwright/test";
import { createTestUser, type TestUser } from "./lib/test-user";

const base = process.argv[2] && !process.argv[2].startsWith("--") ? process.argv[2] : "http://localhost:5173";
const lang = process.argv.includes("--lang") ? process.argv[process.argv.indexOf("--lang") + 1] ?? "hi" : "hi";
const dir = new URL("../spike-output/", import.meta.url).pathname;
const micDir = `${dir}fake-mic/`;
await mkdir(`${dir}screens`, { recursive: true });

// Build a looping fake-mic WAV: 3 s silence, then each line followed by 5 s of silence.
const rate = 16_000;
const silence = (s: number) => new Uint8Array(rate * 2 * s);
const parts: Uint8Array[] = [silence(3)];
for (let i = 1; i <= 3; i++) {
  const f = Bun.file(`${micDir}${lang}-${i}.pcm`);
  if (!(await f.exists())) {
    console.error(`Missing ${micDir}${lang}-${i}.pcm. Run: bun run test:call http://localhost:5173 --lang ${lang}`);
    process.exit(1);
  }
  parts.push(new Uint8Array(await f.arrayBuffer()), silence(5));
}
const pcm = Buffer.concat(parts);
const header = Buffer.alloc(44);
header.write("RIFF", 0);
header.writeUInt32LE(36 + pcm.length, 4);
header.write("WAVEfmt ", 8);
header.writeUInt32LE(16, 16);
header.writeUInt16LE(1, 20);
header.writeUInt16LE(1, 22);
header.writeUInt32LE(rate, 24);
header.writeUInt32LE(rate * 2, 28);
header.writeUInt16LE(2, 32);
header.writeUInt16LE(16, 34);
header.write("data", 36);
header.writeUInt32LE(pcm.length, 40);
const wavPath = `${micDir}browser-${lang}.wav`;
await Bun.write(wavPath, Buffer.concat([header, pcm]));

const browser = await chromium.launch({
  args: [
    "--use-fake-ui-for-media-stream",
    "--use-fake-device-for-media-stream",
    `--use-file-for-fake-audio-capture=${wavPath}`,
    "--autoplay-policy=no-user-gesture-required",
  ],
});
const isLocal = /localhost|127\.0\.0\.1/.test(base);
const asUser = process.argv.includes("--user");
let testUser: TestUser | null = null;
const context = await browser.newContext({
  viewport: { width: 360, height: 800 },
  permissions: ["microphone"],
  ...(isLocal ? { extraHTTPHeaders: { "x-real-ip": `browser-test-${crypto.randomUUID().slice(0, 8)}` } } : {}),
});
if (asUser) {
  testUser = await createTestUser({ firstName: "Rohan" });
  const [name, value] = testUser.cookie.split("=") as [string, string];
  await context.addCookies([{ name, value, url: base }]);
}
const page = await context.newPage();
const errors: string[] = [];
page.on("console", (m) => m.type() === "error" && errors.push(m.text()));
page.on("pageerror", (e) => errors.push(e.message));

const t0 = Date.now();
if (asUser) {
  await page.goto(`${base}/app/call?mode=now`, { waitUntil: "networkidle" });
  await page.getByText("Calling you").waitFor({ timeout: 15_000 });
  console.log(`✅ ${((Date.now() - t0) / 1000).toFixed(1)}s  phone ringing, call prepared`);
  await page.getByRole("button", { name: /Answer Mummy's call/ }).click();
} else {
  await page.goto(base, { waitUntil: "networkidle" });
  if (lang === "en") await page.getByText("English", { exact: true }).click({ force: true });
  // The 3D phone sways gently while it rings, so skip the "stable element" wait.
  await page.getByRole("button", { name: /Uses your microphone/ }).click({ force: true });
}

const captions = page.getByLabel("Live captions");
const result = { mummyLines: 0, youLines: 0, meterShown: false, hungUp: false };
try {
  await captions.getByText(/AI मम्मी|AI Mummy/).first().waitFor({ timeout: 15_000 });
  console.log(`✅ ${((Date.now() - t0) / 1000).toFixed(1)}s  Mummy's first line on screen`);
  await captions.getByText(/^You/).first().waitFor({ timeout: 40_000 });
  console.log(`✅ ${((Date.now() - t0) / 1000).toFixed(1)}s  caller heard`);
  // Wait for a reply after the caller's line.
  await page.waitForFunction(
    () => {
      const ps = [...document.querySelectorAll('[aria-label="Live captions"] p')].map((p) => p.textContent ?? "");
      const lastYou = ps.map((t) => t.startsWith("You")).lastIndexOf(true);
      return lastYou >= 0 && ps.slice(lastYou + 1).some((t) => t.startsWith("Mummy"));
    },
    undefined,
    { timeout: 20_000 },
  );
  console.log(`✅ ${((Date.now() - t0) / 1000).toFixed(1)}s  Mummy replied`);
  result.meterShown = await page
    .locator('[role="meter"][aria-valuetext$="% bahana"]')
    .first()
    .waitFor({ timeout: 8_000 })
    .then(() => true)
    .catch(() => false);
  console.log(`${result.meterShown ? "✅" : "❌"} Bahana Meter ${result.meterShown ? "moved" : "did not move"}`);
  await page.screenshot({ path: `${dir}screens/live-call-360.png` });
  const texts = await captions.locator("p").allTextContents();
  result.mummyLines = texts.filter((t) => t.startsWith("Mummy")).length;
  result.youLines = texts.filter((t) => t.startsWith("You")).length;
  console.log(texts.map((t) => `   ${t}`).join("\n"));
  await page.getByRole("button", { name: "Hang up" }).click();
  await page.getByText("You hung up.").waitFor({ timeout: 5_000 });
  result.hungUp = true;
  console.log(`✅ hang-up shows the ended screen`);
} catch (err) {
  console.error(`❌ ${err instanceof Error ? err.message.split("\n")[0] : String(err)}`);
  await page.screenshot({ path: `${dir}screens/live-call-failure.png` });
}
if (errors.length) console.log(`Console errors:\n${errors.map((e) => `   ${e}`).join("\n")}`);
await browser.close();
await testUser?.remove();
const ok = result.mummyLines > 0 && result.youLines > 0 && result.meterShown && result.hungUp && errors.length === 0;
console.log(ok ? "\nBrowser call passed" : "\nBrowser call FAILED");
process.exit(ok ? 0 : 1);
