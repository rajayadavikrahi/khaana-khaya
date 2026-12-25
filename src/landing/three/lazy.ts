/** Shared rules for when the landing page may load Three.js. */

export function can3D(): boolean {
  const saveData = (navigator as Navigator & { connection?: { saveData?: boolean } }).connection?.saveData === true;
  if (saveData) return false;
  try {
    const c = document.createElement("canvas");
    return Boolean(c.getContext("webgl2") ?? c.getContext("webgl"));
  } catch {
    return false;
  }
}

/**
 * Runs fn once, after the person first touches, scrolls, types or moves the
 * mouse, and then only in idle time, so loading 3D never blocks the first view.
 * Returns a cancel function.
 */
export function afterFirstInteraction(fn: () => void, delayMs = 0): () => void {
  const events = ["pointermove", "pointerdown", "keydown", "scroll", "touchstart", "wheel"] as const;
  let timer = 0;
  let idle = 0;
  let done = false;
  const ric = typeof window.requestIdleCallback === "function";
  const trigger = () => {
    if (done) return;
    done = true;
    for (const e of events) window.removeEventListener(e, trigger);
    timer = window.setTimeout(() => {
      if (ric) idle = window.requestIdleCallback(fn, { timeout: 1500 });
      else timer = window.setTimeout(fn, 50);
    }, delayMs);
  };
  for (const e of events) window.addEventListener(e, trigger, { once: true, passive: true });
  return () => {
    done = true;
    for (const e of events) window.removeEventListener(e, trigger);
    window.clearTimeout(timer);
    if (ric && idle) window.cancelIdleCallback(idle);
  };
}
