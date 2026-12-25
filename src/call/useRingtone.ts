import { useEffect } from "react";

/**
 * A synthesized ringtone (no audio file): two 425 Hz bursts, then a pause.
 * Browsers only allow sound after the user has interacted with the page, so
 * this may stay silent when the page was opened from a notification.
 */
export function useRingtone(active: boolean) {
  useEffect(() => {
    if (!active || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    let ctx: AudioContext;
    try {
      ctx = new AudioContext();
    } catch {
      return;
    }
    let stopped = false;
    const burst = (at: number) => {
      const o = ctx.createOscillator();
      const g = ctx.createGain();
      o.frequency.value = 425;
      g.gain.setValueAtTime(0, at);
      g.gain.linearRampToValueAtTime(0.15, at + 0.02);
      g.gain.setValueAtTime(0.15, at + 0.38);
      g.gain.linearRampToValueAtTime(0, at + 0.4);
      o.connect(g).connect(ctx.destination);
      o.start(at);
      o.stop(at + 0.42);
    };
    const loop = () => {
      if (stopped || ctx.state !== "running") return;
      const t = ctx.currentTime + 0.05;
      burst(t);
      burst(t + 0.6);
    };
    void ctx.resume().then(loop).catch(() => undefined);
    const id = setInterval(loop, 3000);
    return () => {
      stopped = true;
      clearInterval(id);
      void ctx.close().catch(() => undefined);
    };
  }, [active]);
}
