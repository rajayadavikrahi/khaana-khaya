import { useReducedMotion } from "motion/react";
import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { BODY, FIT, SCREEN, type PhoneHandle } from "./dims";

function webglOk(): boolean {
  try {
    const c = document.createElement("canvas");
    return Boolean(c.getContext("webgl2") ?? c.getContext("webgl"));
  } catch {
    return false;
  }
}

/**
 * The burgundy phone. The screen is always rendered into one element (a portal),
 * so the live call keeps its state when the flat phone becomes the 3D one.
 * Three.js loads after the first interaction or 3.5 s, only between calls,
 * and never with Save-Data or without WebGL.
 */
export function Device({ ringing, idle, children }: { ringing: boolean; idle: boolean; children: ReactNode }) {
  const [host] = useState(() => document.createElement("div"));
  const stage = useRef<HTMLDivElement>(null);
  const slot = useRef<HTMLDivElement>(null);
  const handle = useRef<PhoneHandle | null>(null);
  const [mode, setMode] = useState<"flat" | "3d">("flat");
  const [scale, setScale] = useState(0.7);
  const reduce = useReducedMotion() ?? false;
  const idleRef = useRef(idle);
  useEffect(() => {
    idleRef.current = idle;
  }, [idle]);

  // Flat phone: the screen sits in the slot, the phone scales to the stage.
  useLayoutEffect(() => {
    if (mode !== "flat" || !slot.current) return;
    Object.assign(host.style, { position: "relative", width: `${SCREEN.w}px`, height: `${SCREEN.h}px`, borderRadius: `${SCREEN.r}px`, overflow: "hidden", transform: "" });
    slot.current.appendChild(host);
  }, [mode, host]);

  useEffect(() => {
    const el = stage.current;
    if (!el) return;
    const ro = new ResizeObserver(() => setScale(Math.min(el.clientHeight / (BODY.h * FIT.h), el.clientWidth / (BODY.w * FIT.w))));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  useEffect(() => {
    const saveData = (navigator as Navigator & { connection?: { saveData?: boolean } }).connection?.saveData === true;
    if (saveData || !webglOk()) return;
    let cancelled = false;
    let started = false;
    let retry = 0;
    const events = ["pointermove", "pointerdown", "keydown", "scroll", "touchstart"] as const;
    const stopListening = () => {
      for (const e of events) window.removeEventListener(e, start);
      window.clearTimeout(timer);
    };
    function start() {
      if (started || cancelled) return;
      if (!idleRef.current) {
        // Never move the screen mid-call; try again when the call is over.
        window.clearTimeout(retry);
        retry = window.setTimeout(start, 2000);
        return;
      }
      started = true;
      stopListening();
      void import("./phoneScene").then(({ mountPhone }) => {
        if (cancelled || !stage.current) return;
        try {
          handle.current = mountPhone(stage.current, host, {
            reducedMotion: reduce,
            finePointer: window.matchMedia("(pointer: fine)").matches,
            onReady: () => setMode("3d"),
          });
        } catch {
          // Stay flat.
        }
      });
    }
    for (const e of events) window.addEventListener(e, start, { once: true, passive: true });
    const timer = window.setTimeout(start, 3500);
    return () => {
      cancelled = true;
      stopListening();
      window.clearTimeout(retry);
      if (handle.current) {
        handle.current.dispose();
        handle.current = null;
        setMode("flat");
      }
    };
  }, [host, reduce]);

  useEffect(() => {
    if (mode !== "3d") return;
    handle.current?.setRinging(ringing);
    handle.current?.setCalm(!idle);
  }, [ringing, idle, mode]);

  return (
    <div ref={stage} className="relative mx-auto h-[650px] w-full max-w-[470px] touch-pan-y select-none sm:h-[760px]">
      {mode === "flat" && (
        <div className="absolute inset-0 overflow-hidden">
          <div style={{ transform: `translate(-50%, -50%) scale(${scale})` }} className="absolute left-1/2 top-1/2">
            <div
              style={{ width: BODY.w, height: BODY.h, borderRadius: BODY.r }}
              className={`bg-[linear-gradient(145deg,#8a2a45,#4a0f22_45%,#6a1630_70%,#3a0a18)] p-[13px] shadow-[0_50px_90px_-35px_rgba(74,15,34,0.8),inset_0_0_0_2px_rgba(255,255,255,0.14)] ${
                ringing ? "motion-safe:animate-[ring-shake_2.4s_ease-in-out_infinite]" : ""
              }`}
            >
              <div ref={slot} className="size-full overflow-hidden bg-black" style={{ borderRadius: SCREEN.r }} />
            </div>
          </div>
        </div>
      )}
      {mode === "3d" && (
        <p aria-hidden="true" className="pointer-events-none absolute inset-x-0 bottom-0 text-center font-mono text-[0.6875rem] uppercase tracking-[0.1em] text-fg-muted">
          Drag to turn it over
        </p>
      )}
      {createPortal(children, host)}
    </div>
  );
}
