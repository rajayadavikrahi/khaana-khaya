/**
 * bun run setup:keys
 *
 * Generates the secrets the app makes for itself and writes them into .env.
 * Never prints a value. Never overwrites a value that already exists.
 */
import { randomBytes } from "node:crypto";
import { existsSync } from "node:fs";
import * as webpush from "web-push";
import { fillBlanks, readValues } from "./lib/dotenv-file";

const envPath = new URL("../.env", import.meta.url).pathname;
const examplePath = new URL("../.env.example", import.meta.url).pathname;

if (!existsSync(envPath)) {
  if (!existsSync(examplePath)) {
    console.error("❌ No .env or .env.example found in the project root.");
    process.exit(1);
  }
  await Bun.write(envPath, await Bun.file(examplePath).text());
  console.log("• Created .env from .env.example");
}

const text = await Bun.file(envPath).text();
const current = readValues(text);
const isBlank = (key: string) => (current.get(key) ?? "") === "";

const updates: Record<string, string> = {};
if (isBlank("BETTER_AUTH_SECRET")) updates.BETTER_AUTH_SECRET = randomBytes(32).toString("base64");
if (isBlank("CALL_TICKET_SECRET")) updates.CALL_TICKET_SECRET = randomBytes(32).toString("base64");
if (isBlank("DATA_ENCRYPTION_KEY")) updates.DATA_ENCRYPTION_KEY = randomBytes(32).toString("base64");
if (isBlank("CRON_SECRET")) updates.CRON_SECRET = randomBytes(32).toString("base64url");
if (isBlank("PHONE_BRIDGE_SECRET")) updates.PHONE_BRIDGE_SECRET = randomBytes(32).toString("base64url");

const vapidPublicBlank = isBlank("VAPID_PUBLIC_KEY");
const vapidPrivateBlank = isBlank("VAPID_PRIVATE_KEY");
if (vapidPublicBlank && vapidPrivateBlank) {
  const keys = webpush.generateVAPIDKeys();
  updates.VAPID_PUBLIC_KEY = keys.publicKey;
  updates.VAPID_PRIVATE_KEY = keys.privateKey;
} else if (vapidPublicBlank !== vapidPrivateBlank) {
  console.warn(
    "⚠️  Only one of VAPID_PUBLIC_KEY / VAPID_PRIVATE_KEY is set. They must be a pair.\n" +
      "   Clear both in .env and run this again to make a new pair.",
  );
}

const result = fillBlanks(text, updates);
if (result.written.length > 0) await Bun.write(envPath, result.text);

const all = ["BETTER_AUTH_SECRET", "CALL_TICKET_SECRET", "DATA_ENCRYPTION_KEY", "VAPID_PUBLIC_KEY", "VAPID_PRIVATE_KEY", "CRON_SECRET", "PHONE_BRIDGE_SECRET"];
for (const key of all) {
  if (result.written.includes(key)) console.log(`✅ ${key}  generated`);
  else console.log(`•  ${key}  already set, left as is`);
}
