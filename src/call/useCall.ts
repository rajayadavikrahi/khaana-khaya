import { useCallback, useEffect, useRef, useState } from "react";
import { z } from "zod";
import { serverMessage, type ServerMessage } from "../../shared/call-protocol";
import { PcmPlayer } from "./player";
import micWorkletUrl from "./mic-worklet.ts?worker&url";

export type CallPhase = "idle" | "connecting" | "live" | "ended";
export type LiveState = "mummy" | "listening" | "thinking";
export type Caption = { id: number; who: "mummy" | "you"; text: string; final: boolean };
export type Meter = { excuse: number; status: "done" | "will_do" | "not_done" | "dodging" | "unclear" };

export type CallState = {
  phase: CallPhase;
  live: LiveState;
  captions: Caption[];
  meter: Meter | null;
  gentle: { name: string; numbers: string[] } | null;
  notice: string | null;
  /** Shown when the call ends or can't start. */
  endText: string | null;
  endedOk: boolean;
  elapsed: number;
  maxSeconds: number;
  muted: boolean;
};

const initial: CallState = {
  phase: "idle",
  live: "mummy",
  captions: [],
  meter: null,
  gentle: null,
  notice: null,
  endText: null,
  endedOk: false,
  elapsed: 0,
  maxSeconds: 60,
  muted: false,
};

const ticketResponse = z.object({ ticket: z.string(), maxSeconds: z.number() });
const errorResponse = z.object({ message: z.string() });

type Resources = {
  ctx: AudioContext;
  stream: MediaStream;
  node: AudioWorkletNode;
  player: PcmPlayer;
  ws: WebSocket | null;
  timer: ReturnType<typeof setInterval> | null;
};

function micErrorText(err: unknown): string {
  const name = err instanceof DOMException ? err.name : "";
  if (name === "NotAllowedError" || name === "SecurityError")
    return "Mummy can't hear you. Allow the microphone for this site in your browser settings, then tap Answer again.";
  if (name === "NotFoundError") return "No microphone found. Plug one in or try on your phone.";
  return "Couldn't start the microphone. Close other apps using it and try again.";
}

/** Starts and runs a demo call against /api/call. */
export function useCall() {
  const [state, setState] = useState<CallState>(initial);
  const res = useRef<Resources | null>(null);
  const live = useRef<LiveState>("mummy");
  const muted = useRef(false);
  const sampleRate = useRef(22_050);
  const captionId = useRef(0);
  const endedRef = useRef(false);
  const connectedRef = useRef(false);

  const patch = useCallback((p: Partial<CallState> | ((s: CallState) => Partial<CallState>)) => {
    setState((s) => ({ ...s, ...(typeof p === "function" ? p(s) : p) }));
  }, []);

  const cleanup = useCallback(() => {
    const r = res.current;
    res.current = null;
    if (!r) return;
    if (r.timer) clearInterval(r.timer);
    r.player.stop();
    r.node.port.onmessage = null;
    r.node.disconnect();
    for (const t of r.stream.getTracks()) t.stop();
    if (r.ws && r.ws.readyState <= WebSocket.OPEN) r.ws.close(1000, "client_done");
    void r.ctx.close().catch(() => undefined);
  }, []);

  const finish = useCallback(
    (text: string, ok: boolean) => {
      if (endedRef.current) return;
      endedRef.current = true;
      cleanup();
      patch({ phase: "ended", endText: text, endedOk: ok, notice: null });
    },
    [cleanup, patch],
  );

  useEffect(() => () => cleanup(), [cleanup]);

  const setLive = useCallback(
    (l: LiveState) => {
      live.current = l;
      patch({ live: l });
    },
    [patch],
  );

  const onServerMessage = useCallback(
    (m: ServerMessage) => {
      switch (m.t) {
        case "connected": {
          connectedRef.current = true;
          patch({ phase: "live", maxSeconds: m.maxSeconds });
          const r = res.current;
          if (r) {
            const started = Date.now();
            r.timer = setInterval(() => patch({ elapsed: Math.floor((Date.now() - started) / 1000) }), 500);
          }
          break;
        }
        case "speak_start":
          sampleRate.current = m.sampleRate;
          setLive("mummy");
          patch((s) => ({ captions: [...s.captions, { id: ++captionId.current, who: "mummy" as const, text: m.text, final: true }].slice(-6) }));
          break;
        case "speak_end":
          res.current?.player.markEnd();
          break;
        case "listening":
          setLive("listening");
          break;
        case "you_partial":
        case "you_final": {
          const final = m.t === "you_final";
          patch((s) => {
            const last = s.captions[s.captions.length - 1];
            if (last && last.who === "you" && !last.final) {
              return { captions: [...s.captions.slice(0, -1), { ...last, text: m.text, final }] };
            }
            return { captions: [...s.captions, { id: ++captionId.current, who: "you" as const, text: m.text, final }].slice(-6) };
          });
          break;
        }
        case "thinking":
          setLive("thinking");
          break;
        case "meter":
          patch({ meter: { excuse: m.excuse, status: m.status } });
          break;
        case "gentle":
          patch({ gentle: { name: m.helplineName, numbers: m.numbers }, meter: null });
          break;
        case "notice":
          patch({ notice: m.text });
          break;
        case "ended":
          finish(m.text, m.reason !== "error");
          break;
        default:
          break;
      }
    },
    [finish, patch, setLive],
  );

  const answer = useCallback(
    async (lang: "hi" | "en") => {
      if (res.current) return;
      endedRef.current = false;
      connectedRef.current = false;
      captionId.current = 0;
      setState({ ...initial, phase: "connecting" });

      // Audio must start inside the tap, or phones block it.
      const ctx = new AudioContext();
      void ctx.resume();

      let stream: MediaStream;
      try {
        stream = await navigator.mediaDevices.getUserMedia({
          audio: { channelCount: 1, echoCancellation: true, noiseSuppression: true, autoGainControl: true },
        });
      } catch (err) {
        void ctx.close();
        endedRef.current = true;
        patch({ phase: "ended", endText: micErrorText(err), endedOk: false });
        return;
      }

      let node: AudioWorkletNode;
      try {
        await ctx.audioWorklet.addModule(micWorkletUrl);
        node = new AudioWorkletNode(ctx, "kk-mic");
      } catch {
        for (const t of stream.getTracks()) t.stop();
        void ctx.close();
        endedRef.current = true;
        patch({ phase: "ended", endText: "This browser can't run the call. Try the latest Chrome, Safari or Firefox.", endedOk: false });
        return;
      }
      const source = ctx.createMediaStreamSource(stream);
      const silent = ctx.createGain();
      silent.gain.value = 0;
      source.connect(node);
      node.connect(silent).connect(ctx.destination);

      const player = new PcmPlayer(ctx, () => {
        const ws = res.current?.ws;
        if (ws?.readyState === WebSocket.OPEN) ws.send(JSON.stringify({ t: "playback_done" }));
      });
      res.current = { ctx, stream, node, player, ws: null, timer: null };

      // Only send the mic while Mummy is listening (half-duplex, see server/call/session.ts).
      node.port.onmessage = (e: MessageEvent<{ pcm: ArrayBuffer }>) => {
        const ws = res.current?.ws;
        if (live.current !== "listening" || muted.current || ws?.readyState !== WebSocket.OPEN) return;
        ws.send(e.data.pcm);
      };

      let ticket: string;
      try {
        const r = await fetch("/api/call/demo-ticket", {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ lang }),
          signal: AbortSignal.timeout(10_000),
        });
        const json: unknown = await r.json().catch(() => null);
        if (!r.ok) {
          const msg = errorResponse.safeParse(json);
          finish(msg.success ? msg.data.message : "Mummy couldn't call right now. Please try again in a few minutes.", false);
          return;
        }
        const parsed = ticketResponse.parse(json);
        ticket = parsed.ticket;
        patch({ maxSeconds: parsed.maxSeconds });
      } catch {
        finish("No internet connection. Check your network and tap Answer again.", false);
        return;
      }
      if (!res.current) return;

      const proto = location.protocol === "https:" ? "wss:" : "ws:";
      const ws = new WebSocket(`${proto}//${location.host}/api/call/ws?ticket=${encodeURIComponent(ticket)}`);
      ws.binaryType = "arraybuffer";
      res.current.ws = ws;
      ws.onmessage = (e: MessageEvent<unknown>) => {
        if (e.data instanceof ArrayBuffer) {
          res.current?.player.enqueue(e.data, sampleRate.current);
          return;
        }
        if (typeof e.data !== "string") return;
        let json: unknown;
        try {
          json = JSON.parse(e.data);
        } catch {
          return;
        }
        const m = serverMessage.safeParse(json);
        if (m.success) onServerMessage(m.data);
      };
      ws.onclose = () => finish("The call dropped. Check your connection and tap Answer to call again.", false);
      // Never leave "Connecting…" on screen forever.
      setTimeout(() => {
        if (res.current?.ws === ws && !connectedRef.current && !endedRef.current) {
          finish("Couldn't reach Mummy. Check your connection and tap Answer again.", false);
        }
      }, 12_000);
    },
    [finish, onServerMessage, patch],
  );

  const hangup = useCallback(() => {
    const ws = res.current?.ws;
    if (ws?.readyState === WebSocket.OPEN) ws.send(JSON.stringify({ t: "hangup" }));
    finish("You hung up.", true);
  }, [finish]);

  const toggleMute = useCallback(() => {
    muted.current = !muted.current;
    patch({ muted: muted.current });
  }, [patch]);

  const reset = useCallback(() => {
    cleanup();
    endedRef.current = false;
    setState(initial);
  }, [cleanup]);

  return { state, answer, hangup, toggleMute, reset };
}
