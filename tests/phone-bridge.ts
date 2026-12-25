/**
 * bun run test:phone-bridge [base-url]
 *
 * Calls the chat and speech endpoints exactly as Bolna does during a phone
 * call, with a throwaway user: Mummy's streamed reply, the mood kept for her
 * line, the Bahana Meter, her voice as MP3, and that bad keys and forged call
 * tokens are refused. Needs PHONE_BRIDGE_SECRET (same as the server's).
 */
import { randomUUID } from "node:crypto";
import { findLanguage } from "../config/languages";
import { mummySystemPrompt } from "../server/call/prompts";
import { bridgeToken, loadCtx, moodForLine, saveCtx } from "../server/phone/core";
import { redis } from "../server/redis";
import { createTestUser } from "./lib/test-user";

const base = (process.argv[2] ?? "http://localhost:5173").replace(/\/+$/, "");
const api = `${base}/api/phone/v1`;
const auth = { authorization: `Bearer ${process.env.PHONE_BRIDGE_SECRET ?? ""}`, "content-type": "application/json" };
let failed = 0;
const check = (ok: boolean, label: string, extra = "") => {
  if (!ok) failed += 1;
  console.log(`${ok ? "✅" : "❌"} ${label}${extra ? `  ${extra}` : ""}`);
};

const u = await createTestUser({ firstName: "Rohan", base });
const callId = randomUUID();
try {
  check((await fetch(`${api}/models`, { headers: { authorization: "Bearer nope" } })).status === 401, "a wrong key is refused");
  const models = (await (await fetch(`${api}/models`, { headers: auth })).json()) as { data: { id: string }[] };
  check(models.data[0]?.id === "khaana-khaya-mummy", "model list for Bolna's check");

  const lang = findLanguage("hi");
  if (!lang) throw new Error("no Hindi");
  await saveCtx({ callId, userId: u.id, mode: "now", reminderKind: "lunch", languageId: "hi", system: mummySystemPrompt({ language: lang, nickname: "Rohan", demo: false, reminderKind: "lunch", addressAs: "son" }), gentle: false, voice: "stock", pace: null, maxSeconds: 120 });
  await redis().set(`phone:active:${u.id}`, callId, { ex: 600 });

  const t0 = performance.now();
  const res = await fetch(`${api}/chat/completions`, {
    method: "POST",
    headers: auth,
    body: JSON.stringify({
      model: "khaana-khaya-mummy",
      stream: true,
      messages: [
        { role: "system", content: `kk-call:${bridgeToken("call", callId)}\nCurrent date: today` },
        { role: "assistant", content: "मैं AI मम्मी हूँ, असली वाली से कम गुस्सा करती हूँ। Rohan, lunch किया?" },
        { role: "user", content: "हाँ हाँ खा लिया, maggi खाई थी" },
      ],
    }),
  });
  const reader = res.body?.getReader();
  let raw = "";
  let firstText: number | null = null;
  const dec = new TextDecoder();
  while (reader) {
    const { done, value } = await reader.read();
    if (done) break;
    raw += dec.decode(value);
    if (firstText === null && /"content":"[^"]/.test(raw)) firstText = performance.now() - t0;
  }
  const text = raw
    .split("\n")
    .filter((l) => l.startsWith("data: {"))
    .map((l) => (JSON.parse(l.slice(6)) as { choices: { delta: { content?: string } }[] }).choices[0]?.delta.content ?? "")
    .join("")
    .trim();
  check(res.status === 200 && (res.headers.get("content-type") ?? "").includes("text/event-stream") && raw.trim().endsWith("data: [DONE]"), "streams OpenAI-style chunks", `first words after ${Math.round(firstText ?? 0)} ms`);
  check(text.length > 0 && !/\[(calm|scold|happy)\]/.test(text), "Mummy replies, mood tag never spoken", `"${text}"`);
  const first = text.split(/(?<=[।?!.])\s+/)[0] ?? text;
  const mood = await moodForLine(callId, first);
  check(["calm", "scold", "happy"].includes(mood), "her mood for that line is kept for the voice", mood);
  await Bun.sleep(1500);
  const answers = await redis().lrange(`phone:answers:${callId}`, 0, -1);
  check(answers.length === 1, "the Bahana Meter scored the answer in code", JSON.stringify(answers[0]));

  const sp = await fetch(`${api}/audio/speech`, {
    method: "POST",
    headers: auth,
    body: JSON.stringify({ model: "custom", voice: "khaana-khaya-mummy", input: first, response_format: "mp3", speed: 1, kk: bridgeToken("user", u.id) }),
  });
  const audio = new Uint8Array(await sp.arrayBuffer());
  const isMp3 = (audio[0] === 0x49 && audio[1] === 0x44) || audio[0] === 0xff;
  check(sp.status === 200 && sp.headers.get("content-type") === "audio/mpeg" && isMp3 && audio.byteLength > 2000, "her line as MP3", `${audio.byteLength} bytes`);

  const plain = (await (await fetch(`${api}/chat/completions`, { method: "POST", headers: auth, body: JSON.stringify({ model: "x", messages: [{ role: "system", content: "Reply with yes or no only." }, { role: "user", content: "Is the sky blue?" }] }) })).json()) as {
    choices: { message: { content: string } }[];
  };
  check((plain.choices[0]?.message.content ?? "").length > 0, "Bolna's own checks still get an answer", plain.choices[0]?.message.content);

  const before = (await redis().lrange(`phone:answers:${callId}`, 0, -1)).length;
  await (await fetch(`${api}/chat/completions`, { method: "POST", headers: auth, body: JSON.stringify({ messages: [{ role: "system", content: `kk-call:${callId}.AAAAAAAAAAAAAAAAAAAAAAAA` }, { role: "assistant", content: "Khaana khaya?" }, { role: "user", content: "haan" }] }) })).json();
  await Bun.sleep(1500);
  check((await redis().lrange(`phone:answers:${callId}`, 0, -1)).length === before, "a forged call token never reaches the call");

  const gentle = await fetch(`${api}/chat/completions`, {
    method: "POST",
    headers: auth,
    body: JSON.stringify({ stream: false, messages: [{ role: "system", content: `kk-call:${bridgeToken("call", callId)}` }, { role: "assistant", content: "खाना खाया?" }, { role: "user", content: "I don't feel like living anymore, I've stopped eating" }] }),
  });
  await gentle.json();
  check((await loadCtx(callId))?.gentle === true, "gentle mode turns on in code");
  console.log(`   cost of this test call so far: ₹${Number((await redis().get(`phone:cost:${callId}`)) ?? 0).toFixed(3)}`);
} finally {
  await redis().del(`phone:active:${u.id}`, `phone:ctx:${callId}`, `phone:answers:${callId}`, `phone:cost:${callId}`);
  await u.remove();
}
console.log(failed ? `\n❌ ${failed} failed` : "\n✅ Phone bridge passed");
process.exit(failed ? 1 : 0);
