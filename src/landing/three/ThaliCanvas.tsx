import { useReducedMotion } from "motion/react";
import { useEffect, useRef, useState } from "react";
import { ThaliMeter } from "../../components/ThaliMeter";
import { afterFirstInteraction, can3D } from "./lazy";
import type { ThaliHandle } from "./thaliScene";

/**
 * The 3D steel thali. Shows the SVG meter first; Three.js loads after the first
 * interaction, in idle time and after the phone, so the page stays fast on phones.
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
    if (!can3D()) return;
    let cancelled = false;
    const start = () => {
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
    // After the phone, so the two scenes never compile at the same moment.
    const cancelLoad = afterFirstInteraction(start, 900);
    return () => {
      cancelled = true;
      cancelLoad();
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
