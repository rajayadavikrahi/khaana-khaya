import { useCallback, useEffect, useRef, useState } from "react";
import micWorkletUrl from "../call/mic-worklet.ts?worker&url";

/**
 * Live microphone recorder: 16 kHz mono 16-bit PCM from the same worklet the
 * call uses. Never accepts files. Reports a level (0..1) for the meter.
 */
function concat(xs: Uint8Array[]): Uint8Array {
  const out = new Uint8Array(xs.reduce((n, x) => n + x.byteLength, 0));
  let o = 0;
  for (const x of xs) {
    out.set(x, o);
    o += x.byteLength;
  }
  return out;
}

export type RecorderState = { recording: boolean; level: number; seconds: number; error: "mic_blocked" | "unsupported" | null };

export function useRecorder(opts: { maxSeconds: number; chunkSeconds?: number; onChunk?: (pcm: Uint8Array) => void; onDone?: (pcm: Uint8Array) => void }) {
  const [state, setState] = useState<RecorderState>({ recording: false, level: 0, seconds: 0, error: null });
  const parts = useRef<Uint8Array[]>([]);
  const chunk = useRef<Uint8Array[]>([]);
  const chunkBytes = useRef(0);
  const total = useRef(0);
  const res = useRef<{ ctx: AudioContext; stream: MediaStream; node: AudioWorkletNode } | null>(null);
  const resolveStop = useRef<((pcm: Uint8Array) => void) | null>(null);
  const optsRef = useRef(opts);
  useEffect(() => {
    optsRef.current = opts;
  });


  const teardown = useCallback(() => {
    const r = res.current;
    res.current = null;
    if (!r) return;
    r.node.port.onmessage = null;
    r.node.disconnect();
    for (const t of r.stream.getTracks()) t.stop();
    void r.ctx.close().catch(() => undefined);
  }, []);

  const finish = useCallback(() => {
    teardown();
    if (chunk.current.length && optsRef.current.onChunk) optsRef.current.onChunk(concat(chunk.current));
    chunk.current = [];
    chunkBytes.current = 0;
    const pcm = concat(parts.current);
    setState((s) => ({ ...s, recording: false, level: 0 }));
    resolveStop.current?.(pcm);
    resolveStop.current = null;
    optsRef.current.onDone?.(pcm);
  }, [teardown]);

  useEffect(() => () => teardown(), [teardown]);

  const start = useCallback(async () => {
    if (res.current) return;
    parts.current = [];
    chunk.current = [];
    chunkBytes.current = 0;
    total.current = 0;
    const ctx = new AudioContext();
    void ctx.resume();
    let stream: MediaStream;
    try {
      stream = await navigator.mediaDevices.getUserMedia({ audio: { channelCount: 1, echoCancellation: true, noiseSuppression: true, autoGainControl: true } });
    } catch {
      void ctx.close();
      setState({ recording: false, level: 0, seconds: 0, error: "mic_blocked" });
      return;
    }
    let node: AudioWorkletNode;
    try {
      await ctx.audioWorklet.addModule(micWorkletUrl);
      node = new AudioWorkletNode(ctx, "kk-mic");
    } catch {
      for (const t of stream.getTracks()) t.stop();
      void ctx.close();
      setState({ recording: false, level: 0, seconds: 0, error: "unsupported" });
      return;
    }
    const silent = ctx.createGain();
    silent.gain.value = 0;
    ctx.createMediaStreamSource(stream).connect(node);
    node.connect(silent).connect(ctx.destination);
    res.current = { ctx, stream, node };
    setState({ recording: true, level: 0, seconds: 0, error: null });

    const chunkMax = (optsRef.current.chunkSeconds ?? 0) * 32_000;
    node.port.onmessage = (e: MessageEvent<{ pcm: ArrayBuffer; peak: number }>) => {
      const frame = new Uint8Array(e.data.pcm);
      parts.current.push(frame);
      total.current += frame.byteLength;
      if (chunkMax > 0 && optsRef.current.onChunk) {
        chunk.current.push(frame);
        chunkBytes.current += frame.byteLength;
        if (chunkBytes.current >= chunkMax) {
          optsRef.current.onChunk(concat(chunk.current));
          chunk.current = [];
          chunkBytes.current = 0;
        }
      }
      const seconds = total.current / 32_000;
      setState((s) => ({ ...s, level: Math.min(1, e.data.peak * 1.4), seconds }));
      if (seconds >= optsRef.current.maxSeconds) finish();
    };
  }, [finish]);

  /** Stops and returns everything recorded. */
  const stop = useCallback(() => {
    return new Promise<Uint8Array>((resolve) => {
      if (!res.current) {
        resolve(concat(parts.current));
        return;
      }
      resolveStop.current = resolve;
      finish();
    });
  }, [finish]);

  return { state, start, stop, take: () => concat(parts.current) };
}
