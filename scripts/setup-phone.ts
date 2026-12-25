/**
 * bun run setup:phone [https://your-app.vercel.app]
 *
 * Registers our chat endpoint (Mummy's brain, Sarvam 105B) and speech endpoint
 * (her cloned voice) with Bolna, so Bolna's phone calls use them. Safe to run
 * again: existing entries are replaced so they point at this URL with the
 * current bridge secret. Never prints a key.
 *
 * Needs BOLNA_API_KEY and PHONE_BRIDGE_SECRET in .env (bun run setup:keys makes the secret).
 */
import { phone } from "../config/phone";
import { env } from "../server/env";
import { bolna } from "../server/phone/bolna";

const arg = process.argv[2];
const appUrl = (arg ?? process.env.APP_URL ?? "").replace(/\/+$/, "");
if (!appUrl.startsWith("https://")) {
  console.error("❌ Give the public https URL of the app, e.g. bun run setup:phone https://khaana-khaya.vercel.app (Bolna can't reach localhost).");
  process.exit(1);
}
const { PHONE_BRIDGE_SECRET } = env("phone");
const base = `${appUrl}/api/phone/v1`;

/** Bolna's list responses vary in shape; find entries by name anywhere in them. */
function findIds(list: unknown, name: string, nameKeys: string[]): string[] {
  const out: string[] = [];
  const visit = (v: unknown) => {
    if (Array.isArray(v)) return v.forEach(visit);
    if (v && typeof v === "object") {
      const o = v as Record<string, unknown>;
      if (nameKeys.some((k) => o[k] === name) && typeof (o.id ?? o._id) === "string") out.push(String(o.id ?? o._id));
      Object.values(o).forEach(visit);
    }
  };
  visit(list);
  return out;
}

// 1. Check our endpoint answers with the secret before telling Bolna about it.
const probe = await fetch(`${base}/models`, { headers: { authorization: `Bearer ${PHONE_BRIDGE_SECRET}` } }).catch(() => null);
if (!probe?.ok) {
  console.error(`❌ ${base}/models did not answer (${probe?.status ?? "no response"}). Deploy first, with PHONE_BRIDGE_SECRET set on the server.`);
  process.exit(1);
}
console.log("✅ Our phone endpoints answer");

// 2. Mummy's brain.
for (const id of findIds(await bolna.listCustomModels(), phone.customModelName, ["custom_model_name", "model_name", "name"])) {
  await bolna.deleteCustomModel(id).catch(() => undefined);
}
await bolna.addCustomModel({ custom_model_name: phone.customModelName, custom_model_url: base, custom_model_key: PHONE_BRIDGE_SECRET, custom_model_family: phone.customModelFamily, custom_model_languages: "hi,en,mr" });
console.log(`✅ Custom LLM "${phone.customModelName}" → ${base}`);

// 3. Her voice.
for (const id of findIds(await bolna.listCustomTts(), phone.customVoiceName, ["custom_tts_voice", "voice", "name"])) {
  await bolna.deleteCustomTts(id).catch(() => undefined);
}
await bolna.addCustomTts({ custom_tts_voice: phone.customVoiceName, custom_tts_model: phone.customModelName, custom_tts_url: base, custom_tts_key: PHONE_BRIDGE_SECRET });
console.log(`✅ Custom voice "${phone.customVoiceName}" → ${base}/audio/speech`);

const me = await bolna.me().catch(() => null);
if (me?.wallet !== undefined) console.log(`•  Bolna wallet balance: ${me.wallet.toFixed(2)}`);
console.log("\nDone. Verify your number in Settings → Phone calls, then tap Ring my phone.");
