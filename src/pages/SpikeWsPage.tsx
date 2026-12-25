import { useEffect, useRef, useState } from "react";
import { z } from "zod";

/** Step 2 diagnostic: hold a secure WebSocket to the Bun function and show how long it lasts. */
const serverMessage = z.discriminatedUnion("t", [
  z.object({ t: z.literal("hello"), instanceId: z.string(), runtime: z.string() }),
  z.object({ t: z.literal("tick"), connectedMs: z.number() }),
  z.object({ t: z.literal("pong"), id: z.number(), connectedMs: z.number() }),
]);

type Status = "connecting" | "open" | "closed";
const targetSeconds = 200;

export function SpikeWsPage() {
  const [status, setStatus] = useState<Status>("connecting");
  const [seconds, setSeconds] = useState(0);
  const [rtts, setRtts] = useState<number[]>([]);
  const [info, setInfo] = useState("");
  const [closeInfo, setCloseInfo] = useState("");
  const sent = useRef(new Map<number, number>());

  useEffect(() => {
    const proto = location.protocol === "https:" ? "wss:" : "ws:";
    const ws = new WebSocket(`${proto}//${location.host}/api/spike/ws`);
    const started = performance.now();
    let id = 0;
    let pinger: ReturnType<typeof setInterval> | undefined;
    const clock = setInterval(() => setSeconds(Math.floor((performance.now() - started) / 1000)), 500);

    ws.onopen = () => {
      setStatus("open");
      pinger = setInterval(() => {
        id += 1;
        sent.current.set(id, performance.now());
        ws.send(JSON.stringify({ t: "ping", id }));
        if (performance.now() - started > targetSeconds * 1000) ws.close(1000, "test done");
      }, 5000);
    };
    ws.onmessage = (e: MessageEvent<unknown>) => {
      if (typeof e.data !== "string") return;
      const parsed = serverMessage.safeParse(JSON.parse(e.data));
      if (!parsed.success) return;
      const m = parsed.data;
      if (m.t === "hello") setInfo(`${m.runtime} · instance ${m.instanceId}`);
      if (m.t === "pong") {
        const at = sent.current.get(m.id);
        if (at !== undefined) setRtts((r) => [...r, Math.round(performance.now() - at)]);
      }
    };
    ws.onclose = (e) => {
      setStatus("closed");
      setCloseInfo(`code ${e.code}${e.reason ? ` · ${e.reason}` : ""}`);
      clearInterval(pinger);
      clearInterval(clock);
    };
    return () => {
      clearInterval(pinger);
      clearInterval(clock);
      ws.close();
    };
  }, []);

  const sorted = [...rtts].sort((a, b) => a - b);
  const median = sorted.length ? sorted[Math.floor((sorted.length - 1) / 2)] : undefined;

  return (
    <main className="mx-auto max-w-xl px-4 py-12 font-sans">
      <p className="font-mono text-xs uppercase tracking-widest text-neutral-500">Diagnostics</p>
      <h1 className="mt-2 text-3xl font-light tracking-tight">WebSocket hold test</h1>
      <dl className="mt-8 grid grid-cols-2 gap-y-2 border-t border-neutral-200 pt-4" aria-live="polite">
        <dt>Status</dt>
        <dd data-testid="status">{status}</dd>
        <dt>Connected for</dt>
        <dd data-testid="seconds">{seconds} s / {targetSeconds} s</dd>
        <dt>Server</dt>
        <dd>{info || "…"}</dd>
        <dt>Pings answered</dt>
        <dd data-testid="pongs">{rtts.length}</dd>
        <dt>Median round trip</dt>
        <dd>{median === undefined ? "…" : `${median} ms`}</dd>
        <dt>Closed</dt>
        <dd data-testid="close">{closeInfo || "not yet"}</dd>
      </dl>
    </main>
  );
}
