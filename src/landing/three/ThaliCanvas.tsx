import { useReducedMotion } from "motion/react";
import { useEffect, useRef, useState } from "react";
import { ThaliMeter } from "../../components/ThaliMeter";
import type { ThaliHandle } from "./thaliScene";

function webglOk(): boolean {
  try {
    const c = document.createElement("canvas");
    return Boolean(c.getContext("webgl2") ?? c.getContext("webgl"));
  } catch {
    return false;
  }
}

/**
 * The 3D steel thali. Shows the SVG meter first; Three.js loads on the first
 * interaction (or after a few idle seconds) so the page stays fast on phones.
 */
export function ThaliCanvas({ value, label }: { value: number | null; label: string }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const handle = useRef<ThaliHandle | null>(null);
  const [ready, setReady] = useState(false);
  const reduce = useReducedMotion() ?? false;
  const valueRef = useRef(value);
  useEffect(() => {
    valueRef.current = value;
    handle.current?.setValue(value);
  }, [value]);

  useEffect(() => {
    const saveData = (navigator as Navigator & { connection?: { saveData?: boolean } }).connection?.saveData === true;
    if (saveData || !webglOk()) return;
    let cancelled = false;
    let started = false;
    const start = () => {
      if (started) return;
      started = true;
      cleanupTriggers();
      void import("./thaliScene").then(({ mountThali }) => {
        if (cancelled || !canvas.current) return;
        try {
          handle.current = mountThali(canvas.current, { reducedMotion: reduce, onFirstFrame: () => setReady(true) });
          handle.current.setValue(valueRef.current);
        } catch {
          // No 3D: the SVG thali stays.
        }
      });
    };
    const events = ["pointermove", "pointerdown", "keydown", "scroll", "touchstart"] as const;
    for (const e of events) window.addEventListener(e, start, { once: true, passive: true });
    const idle = window.setTimeout(start, 3500);
    function cleanupTriggers() {
      for (const e of events) window.removeEventListener(e, start);
      window.clearTimeout(idle);
    }
    return () => {
      cancelled = true;
      cleanupTriggers();
      handle.current?.dispose();
      handle.current = null;
    };
  }, [reduce]);

  return (
    <div>
      <div className="relative aspect-square w-full" role="img" aria-label={label}>
      <div className={`absolute inset-0 grid place-items-center transition-opacity duration-700 ${ready ? "opacity-0" : "opacity-100"}`} aria-hidden="true">
        <ThaliMeter value={value} size={300} className="max-w-[80%]" />
      </div>
      <canvas ref={canvas} className={`absolute inset-0 size-full touch-pan-y transition-opacity duration-700 ${ready ? "opacity-100" : "opacity-0"}`} aria-hidden="true" />
      </div>
      <div aria-hidden="true" className="-mt-4 flex justify-between px-[12%] font-mono text-[0.625rem] font-semibold uppercase tracking-[0.12em] text-fg-muted">
        <span>← Sach</span>
        <span className="text-mirchi-text">Bahana →</span>
      </div>
    </div>
  );
}
