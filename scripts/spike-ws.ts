/**
 * bun run spike:ws <base-url> [seconds] [--bypass <token>]
 *
 * Holds a WebSocket to <base-url>/api/spike/ws, pings every 5 s and reports
 * how long it stayed open and the round-trip times. Default 200 s.
 */
const base = process.argv[2];
if (!base) {
  console.error("Usage: bun run spike:ws https://your-preview.vercel.app [seconds] [--bypass token]");
  process.exit(1);
}
const seconds = Number(process.argv[3] && !process.argv[3].startsWith("--") ? process.argv[3] : 200);
const bypassIdx = process.argv.indexOf("--bypass");
const bypass = bypassIdx >= 0 ? process.argv[bypassIdx + 1] : undefined;

const url = new URL("/api/spike/ws", base);
url.protocol = url.protocol === "https:" ? "wss:" : "ws:";
const headers: Record<string, string> = {};
if (bypass) headers["x-vercel-protection-bypass"] = bypass;

const t0 = performance.now();
const ws = new WebSocket(url.toString(), { headers });
const sent = new Map<number, number>();
const rtts: number[] = [];
let id = 0;
let pinger: ReturnType<typeof setInterval> | undefined;

ws.onopen = () => {
  console.log(`open after ${Math.round(performance.now() - t0)} ms → ${url.host}`);
  pinger = setInterval(() => {
    const elapsed = (performance.now() - t0) / 1000;
    if (elapsed >= seconds) {
      ws.close(1000, "test done");
      return;
    }
    id += 1;
    sent.set(id, performance.now());
    ws.send(JSON.stringify({ t: "ping", id }));
  }, 5000);
};
ws.onmessage = (e) => {
  const m = JSON.parse(String(e.data)) as { t: string; id?: number; instanceId?: string; runtime?: string; connectedMs?: number };
  if (m.t === "hello") console.log(`server: ${m.runtime} · instance ${m.instanceId}`);
  if (m.t === "tick") console.log(`tick: connected ${Math.round((m.connectedMs ?? 0) / 1000)} s`);
  if (m.t === "pong" && m.id !== undefined) {
    const at = sent.get(m.id);
    if (at !== undefined) rtts.push(performance.now() - at);
  }
};
ws.onerror = () => console.error("socket error");
ws.onclose = (e) => {
  clearInterval(pinger);
  const held = (performance.now() - t0) / 1000;
  const sorted = [...rtts].sort((a, b) => a - b);
  const pick = (q: number) => Math.round(sorted[Math.min(sorted.length - 1, Math.floor(q * sorted.length))] ?? 0);
  console.log(`\nclosed: code ${e.code}${e.reason ? ` (${e.reason})` : ""}`);
  console.log(`held ${held.toFixed(1)} s · ${rtts.length}/${id} pings answered · RTT median ${pick(0.5)} ms, p90 ${pick(0.9)} ms, max ${pick(1)} ms`);
  process.exit(e.code === 1000 && held >= seconds - 1 && rtts.length === id ? 0 : 1);
};
