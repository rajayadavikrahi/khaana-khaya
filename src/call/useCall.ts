import { useCallback, useEffect, useRef, useState } from "react";
import { z } from "zod";
import { limits } from "../../config/limits";
import { serverMessage, type ServerMessage } from "../../shared/call-protocol";
import micWorkletUrl from "./mic-worklet.ts?worker&url";
import { PcmPlayer } from "./player";

export type CallTarget = { kind: "demo"; lang: "hi" | "en" } | { kind: "user"; mode: "now" | "scheduled" | "test"; reminderId: string | null };

/** idle → (user calls) ringing → connecting → live → ended */
export type CallPhase = "idle" | "ringing" | "connecting" | "live" | "ended";
export type LiveState = "mummy" | "listening" | "thinking";
export type Caption = { id: number; who: "mummy" | "you"; text: string; final: boolean };
export type Meter = { excuse: number; status: "done" | "will_do" | "not_done" | "dodging" | "unclear" };

export type CallState = {
  phase: CallPhase;
  /** For user calls: sockets are open and the first line is ready. */
  prepared: boolean;
  live: LiveState;
  captions: Caption[];
  meter: Meter | null;
  gentle: { name: string; numbers: string[] } | null;
  notice: string | null;
  askPhoto: boolean;
  photoResult: { isFood: boolean; dish: string } | null;
  endText: string | null;
  /** Machine-readable reason a call couldn't start, e.g. "credit_cap". */
  endCode: string | null;
  endedOk: boolean;
  elapsed: number;
  maxSeconds: number;
  muted: boolean;
  voice: "cloned" | "stock" | null;
  callId: string | null;
};

const initial: CallState = {
  phase: "idle",
  prepared: false,
  live: "mummy",
  captions: [],
  meter: null,
  gentle: null,
  notice: null,
  askPhoto: false,
  photoResult: null,
  endText: null,
  endCode: null,
  endedOk: false,
  elapsed: 0,
  maxSeconds: 60,
  muted: false,
  voice: null,
  callId: null,
};

const ticketResponse = z.object({ ticket: z.string(), maxSeconds: z.number() });
const errorResponse = z.object({ message: z.string(), error: z.string().optional() });

type Audio = { ctx: AudioContext; stream: MediaStream; node: AudioWorkletNode; player: PcmPlayer };

function micErrorText(err: unknown): string {
  const name = err instanceof DOMException ? err.name : "";
  if (name === "NotAllowedError" || name === "SecurityError")
    return "Mummy can't hear you. Allow the microphone for this site in your browser settings, then try again.";
  if (name === "NotFoundError") return "No microphone found. Plug one in or try on your phone.";
  return "Couldn't start the microphone. Close other apps using it and try again.";
}

function callIdFromTicket(ticket: string): string | null {
  try {
    const body = ticket.split(".")[0] ?? "";
    const json: unknown = JSON.parse(atob(body.replace(/-/g, "+").replace(/_/g, "/")));
    const p = z.object({ callId: z.string() }).safeParse(json);
    return p.success ? p.data.callId : null;
  } catch {
    return null;
  }
}

/** Runs a call against /api/call. Demo calls start on answer(); user calls ring() first, then answer(). */
export function useCall(target: CallTarget) {
  const [state, setState] = useState<CallState>(initial);
  const ws = useRef<WebSocket | null>(null);
  const audio = useRef<Audio | null>(null);
  const timer = useRef<ReturnType<typeof setInterval> | null>(null);
  const wakeLock = useRef<WakeLockSentinel | null>(null);
  const live = useRef<LiveState>("mummy");
  const muted = useRef(false);
  const interruptible = useRef(false);
  const loud = useRef<{ since: number | null; recent: ArrayBuffer[] }>({ since: null, recent: [] });
  const sampleRate = useRef(22_050);
  const captionId = useRef(0);
  const ended = useRef(false);
  const connected = useRef(false);
  const answered = useRef(false);
  const prepared = useRef(false);
  const reconnectTried = useRef(false);
  const callIdRef = useRef<string | null>(null);
  const targetRef = useRef(target);
  useEffect(() => {
    targetRef.current = target;
  });

  const patch = useCallback((p: Partial<CallState> | ((s: CallState) => Partial<CallState>)) => {
    setState((s) => ({ ...s, ...(typeof p === "function" ? p(s) : p) }));
  }, []);

  const cleanup = useCallback(() => {
    if (timer.current) clearInterval(timer.current);
    timer.current = null;
    void wakeLock.current?.release().catch(() => undefined);
    wakeLock.current = null;
    const a = audio.current;
    audio.current = null;
    if (a) {
      a.player.stop();
      a.node.port.onmessage = null;
      a.node.disconnect();
      for (const t of a.stream.getTracks()) t.stop();
      void a.ctx.close().catch(() => undefined);
    }
    const w = ws.current;
    ws.current = null;
    if (w && w.readyState <= WebSocket.OPEN) w.close(1000, "client_done");
  }, []);

  const finish = useCallback(
    (text: string, ok: boolean) => {
      if (ended.current) return;
      ended.current = true;
      cleanup();
      patch({ phase: "ended", endText: text, endedOk: ok, notice: null, askPhoto: false });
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

  const send = useCallback((data: string | ArrayBuffer) => {
    const w = ws.current;
    if (w?.readyState === WebSocket.OPEN) w.send(data);
  }, []);

  const startTimer = useCallback(() => {
    if (timer.current) return;
    const started = Date.now();
    timer.current = setInterval(() => patch({ elapsed: Math.floor((Date.now() - started) / 1000) }), 500);
    if ("wakeLock" in navigator) {
      void navigator.wakeLock
        .request("screen")
        .then((l) => {
          wakeLock.current = l;
        })
        .catch(() => undefined);
    }
  }, [patch]);

  const onServerMessage = useCallback(
    (m: ServerMessage) => {
      switch (m.t) {
        case "connected":
          connected.current = true;
          patch({ maxSeconds: m.maxSeconds, voice: m.voice, ...(targetRef.current.kind === "demo" ? { phase: "live" as const } : {}) });
          if (targetRef.current.kind === "demo") startTimer();
          break;
        case "ready":
          prepared.current = true;
          patch({ prepared: true });
          if (answered.current && audio.current) {
            send(JSON.stringify({ t: "answer" }));
            patch({ phase: "live" });
            startTimer();
          }
          break;
        case "speak_start":
          sampleRate.current = m.sampleRate;
          interruptible.current = m.interruptible;
          if (live.current !== "mummy") audio.current?.player.newTurn();
          audio.current?.player.startSentence();
          setLive("mummy");
          patch((s) => ({ captions: [...s.captions, { id: ++captionId.current, who: "mummy" as const, text: m.text, final: true }].slice(-6) }));
          break;
        case "speak_end":
          if (audio.current) audio.current.player.markEnd();
          else send(JSON.stringify({ t: "playback_done" }));
          break;
        case "listening":
          setLive("listening");
          break;
        case "you_partial":
        case "you_final": {
          const final = m.t === "you_final";
          patch((s) => {
            const last = s.captions[s.captions.length - 1];
            if (last && last.who === "you" && !last.final) return { captions: [...s.captions.slice(0, -1), { ...last, text: m.text, final }] };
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
          patch({ gentle: { name: m.helplineName, numbers: m.numbers }, meter: null, askPhoto: false });
          break;
        case "ask_photo":
          patch({ askPhoto: true });
          break;
        case "photo_result":
          patch({ photoResult: { isFood: m.isFood, dish: m.dish }, askPhoto: false });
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
    [finish, patch, send, setLive, startTimer],
  );

  /** Microphone + speaker. Must run inside a tap, or phones block audio. */
  const openAudio = useCallback(async (): Promise<boolean> => {
    if (audio.current) return true;
    const ctx = new AudioContext();
    void ctx.resume();
    let stream: MediaStream;
    try {
      stream = await navigator.mediaDevices.getUserMedia({ audio: { channelCount: 1, echoCancellation: true, noiseSuppression: true, autoGainControl: true } });
    } catch (err) {
      void ctx.close();
      finish(micErrorText(err), false);
      return false;
    }
    let node: AudioWorkletNode;
    try {
      await ctx.audioWorklet.addModule(micWorkletUrl);
      node = new AudioWorkletNode(ctx, "kk-mic");
    } catch {
      for (const t of stream.getTracks()) t.stop();
      void ctx.close();
      finish("This browser can't run the call. Try the latest Chrome, Safari or Firefox.", false);
      return false;
    }
    const silent = ctx.createGain();
    silent.gain.value = 0;
    ctx.createMediaStreamSource(stream).connect(node);
    node.connect(silent).connect(ctx.destination);
    const player = new PcmPlayer(ctx, () => send(JSON.stringify({ t: "playback_done" })));
    audio.current = { ctx, stream, node, player };

    // A locked screen or another app can take the mic away.
    for (const track of stream.getAudioTracks()) {
      track.onmute = () => patch({ notice: "Mummy can't hear you right now. Keep the screen on and this page open." });
      track.onunmute = () => patch({ notice: null });
      track.onended = () => patch({ notice: "The microphone stopped. Hang up and call again." });
    }

    const bi = limits.call.bargeIn;
    node.port.onmessage = (e: MessageEvent<{ pcm: ArrayBuffer; peak: number }>) => {
      if (muted.current) return;
      if (live.current === "listening") {
        send(e.data.pcm);
        return;
      }
      // Barge-in: the user keeps talking over Mummy. Echo cancellation keeps her own voice below the threshold.
      if (!bi.enabled || live.current !== "mummy" || !interruptible.current) {
        loud.current = { since: null, recent: [] };
        return;
      }
      const l = loud.current;
      l.recent.push(e.data.pcm);
      if (l.recent.length > 5) l.recent.shift();
      if (e.data.peak < bi.peakThreshold) {
        l.since = null;
        return;
      }
      l.since ??= performance.now();
      if (performance.now() - l.since < bi.holdMs) return;
      const a = audio.current;
      if (!a) return;
      const heard = a.player.heardSentences();
      a.player.stop();
      send(JSON.stringify({ t: "barge_in", heard }));
      setLive("listening");
      // Send what was already said, so the start of the sentence isn't lost.
      for (const f of l.recent) send(f);
      loud.current = { since: null, recent: [] };
    };
    return true;
  }, [finish, patch, send, setLive]);

  const reconnectRef = useRef<() => void>(() => undefined);

  const openSocket = useCallback(
    (ticket: string, prepare: boolean) => {
      const proto = location.protocol === "https:" ? "wss:" : "ws:";
      const socket = new WebSocket(`${proto}//${location.host}/api/call/ws?ticket=${encodeURIComponent(ticket)}${prepare ? "&prepare=1" : ""}`);
      socket.binaryType = "arraybuffer";
      ws.current = socket;
      socket.onmessage = (e: MessageEvent<unknown>) => {
        if (e.data instanceof ArrayBuffer) {
          audio.current?.player.enqueue(e.data, sampleRate.current);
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
      socket.onclose = (e: CloseEvent) => {
        if (ws.current !== socket) return;
        // A dropped network (not a clean close) gets one reconnect.
        if (!ended.current && connected.current && e.code !== 1000 && !reconnectTried.current && callIdRef.current) {
          reconnectRef.current();
          return;
        }
        finish("The call dropped. Check your connection and call again.", false);
      };
      // Never leave "Connecting…" on screen forever.
      setTimeout(() => {
        if (ws.current === socket && !connected.current && !ended.current) finish("Couldn't reach Mummy. Check your connection and try again.", false);
      }, 15_000);
    },
    [finish, onServerMessage],
  );

  const fetchTicket = useCallback(async (): Promise<string | null> => {
    const t = targetRef.current;
    try {
      const r = await fetch(t.kind === "demo" ? "/api/call/demo-ticket" : "/api/call/user/ticket", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(t.kind === "demo" ? { lang: t.lang } : { mode: t.mode, reminderId: t.reminderId }),
        credentials: "same-origin",
        signal: AbortSignal.timeout(10_000),
      });
      const json: unknown = await r.json().catch(() => null);
      if (!r.ok) {
        const msg = errorResponse.safeParse(json);
        if (msg.success && msg.data.error) patch({ endCode: msg.data.error });
        finish(msg.success ? msg.data.message : "Mummy couldn't call right now. Please try again in a few minutes.", false);
        return null;
      }
      const parsed = ticketResponse.parse(json);
      callIdRef.current = callIdFromTicket(parsed.ticket);
      patch({ maxSeconds: parsed.maxSeconds, callId: callIdRef.current });
      return parsed.ticket;
    } catch {
      finish("No internet connection. Check your network and try again.", false);
      return null;
    }
  }, [finish, patch]);

  const reconnect = () => {
    reconnectTried.current = true;
    connected.current = false;
    ws.current = null;
    audio.current?.player.stop();
    patch({ notice: "The line dropped. Reconnecting…" });
    void (async () => {
      try {
        const r = await fetch("/api/call/resume", {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ callId: callIdRef.current }),
          credentials: "same-origin",
          signal: AbortSignal.timeout(10_000),
        });
        const json: unknown = await r.json().catch(() => null);
        const t = z.object({ ticket: z.string() }).safeParse(json);
        if (!r.ok || !t.success || ended.current) {
          finish("The call dropped and couldn't reconnect. Please call again.", false);
          return;
        }
        openSocket(t.data.ticket, false);
        patch({ notice: null });
      } catch {
        finish("The call dropped and couldn't reconnect. Check your connection and call again.", false);
      }
    })();
  };
  useEffect(() => {
    reconnectRef.current = reconnect;
  });

  const reset = useCallback(() => {
    cleanup();
    reconnectTried.current = false;
    callIdRef.current = null;
    ended.current = false;
    connected.current = false;
    answered.current = false;
    prepared.current = false;
    captionId.current = 0;
    live.current = "mummy";
    muted.current = false;
    setState(initial);
  }, [cleanup]);

  /** User calls: open the call while the phone rings, so Mummy speaks the moment it's answered. */
  const ring = useCallback(async () => {
    if (targetRef.current.kind !== "user" || ws.current) return;
    reset();
    patch({ phase: "ringing" });
    const ticket = await fetchTicket();
    if (ticket && !ended.current) openSocket(ticket, true);
  }, [fetchTicket, openSocket, patch, reset]);

  const answer = useCallback(async () => {
    if (targetRef.current.kind === "demo") {
      if (ws.current) return;
      reset();
      patch({ phase: "connecting" });
      if (!(await openAudio())) return;
      const ticket = await fetchTicket();
      if (ticket && !ended.current) openSocket(ticket, false);
      return;
    }
    if (answered.current) return;
    answered.current = true;
    patch({ phase: "connecting" });
    if (!(await openAudio())) return;
    if (prepared.current) {
      send(JSON.stringify({ t: "answer" }));
      patch({ phase: "live" });
      startTimer();
    }
    // Otherwise the "ready" message sends the answer.
  }, [fetchTicket, openAudio, openSocket, patch, reset, send, startTimer]);

  const hangup = useCallback(() => {
    send(JSON.stringify({ t: "hangup" }));
    finish(state.phase === "ringing" ? "You declined the call." : "You hung up.", true);
  }, [finish, send, state.phase]);

  const toggleMute = useCallback(() => {
    muted.current = !muted.current;
    patch({ muted: muted.current });
  }, [patch]);

  const sendPhoto = useCallback(
    (dataUrl: string) => {
      send(JSON.stringify({ t: "photo", data: dataUrl }));
      patch({ askPhoto: false, notice: null });
    },
    [patch, send],
  );

  return { state, ring, answer, hangup, toggleMute, reset, sendPhoto };
}
