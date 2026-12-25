import { useReducedMotion } from "motion/react";
import { useEffect, useRef, type ReactNode } from "react";
import type { Pointer, Scene } from "./engine";

/**
 * Runs a pixel scene on a small canvas scaled up with crisp pixels. It only
 * animates while on screen; with reduced motion it draws one frame and then
 * only reacts to the person's own taps and drags.
 */
export function PixelCanvas({ scene, px = 4, label, className = "", children, pour = false }: { scene: Scene; px?: number; label: string; className?: string; children?: ReactNode; pour?: boolean }) {
  const wrap = useRef<HTMLDivElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const reduce = useReducedMotion() ?? false;

  useEffect(() => {
    const el = wrap.current;
    const cv = canvas.current;
    const ctx = cv?.getContext("2d");
    if (!el || !cv || !ctx) return;
    let w = 0;
    let h = 0;
    let img: ImageData | null = null;
    let raf = 0;
    let visible = false;
    let last = performance.now();
    const start = last;
    const ptr: Pointer = { x: 0, y: 0, vx: 0, vy: 0, inside: false, down: false };

    const frame = (now: number) => {
      raf = 0;
      const dt = Math.min(1 / 30, (now - last) / 1000);
      last = now;
      const t = (now - start) / 1000;
      if (!img) return;
      scene.step(reduce && !scene.busy?.() ? 0 : dt, t, ptr);
      scene.draw(img.data, w, h, reduce ? 0 : t);
      ctx.putImageData(img, 0, 0);
      ptr.vx *= 0.6;
      ptr.vy *= 0.6;
      loop();
    };
    const loop = () => {
      if (raf || !visible || document.hidden) return;
      if (reduce && !scene.busy?.() && !ptr.down) return;
      if (scene.idle?.() && !ptr.down && !ptr.inside) return;
      raf = requestAnimationFrame(frame);
    };
    const kick = () => {
      last = performance.now();
      loop();
    };

    const resize = () => {
      const r = el.getBoundingClientRect();
      const nw = Math.max(8, Math.round(r.width / px));
      const nh = Math.max(8, Math.round(r.height / px));
      if (nw === w && nh === h) return;
      w = nw;
      h = nh;
      cv.width = w;
      cv.height = h;
      img = ctx.createImageData(w, h);
      scene.resize(w, h);
      scene.draw(img.data, w, h, 0);
      ctx.putImageData(img, 0, 0);
      kick();
    };
    const ro = new ResizeObserver(resize);
    ro.observe(el);
    resize();
    const io = new IntersectionObserver(([e]) => {
      visible = Boolean(e?.isIntersecting);
      kick();
    });
    io.observe(el);

    const cellOf = (e: PointerEvent) => {
      const r = el.getBoundingClientRect();
      return { x: ((e.clientX - r.left) / r.width) * w, y: ((e.clientY - r.top) / r.height) * h };
    };
    let downAt = 0;
    const onMove = (e: PointerEvent) => {
      const c = cellOf(e);
      ptr.vx = (c.x - ptr.x) * 30;
      ptr.vy = (c.y - ptr.y) * 30;
      ptr.x = c.x;
      ptr.y = c.y;
      ptr.inside = true;
      kick();
    };
    const onDown = (e: PointerEvent) => {
      const c = cellOf(e);
      ptr.x = c.x;
      ptr.y = c.y;
      ptr.inside = true;
      downAt = performance.now();
      if (pour) {
        ptr.down = true;
        el.setPointerCapture(e.pointerId);
      }
      kick();
    };
    const onUp = (e: PointerEvent) => {
      if (!pour && performance.now() - downAt < 350) {
        const c = cellOf(e);
        scene.tap?.(c.x, c.y);
      }
      ptr.down = false;
      kick();
    };
    const onLeave = () => {
      ptr.inside = false;
      ptr.down = false;
    };
    const onVis = () => kick();
    el.addEventListener("pointermove", onMove);
    el.addEventListener("pointerdown", onDown);
    el.addEventListener("pointerup", onUp);
    el.addEventListener("pointercancel", onLeave);
    el.addEventListener("pointerleave", onLeave);
    document.addEventListener("visibilitychange", onVis);
    return () => {
      cancelAnimationFrame(raf);
      ro.disconnect();
      io.disconnect();
      el.removeEventListener("pointermove", onMove);
      el.removeEventListener("pointerdown", onDown);
      el.removeEventListener("pointerup", onUp);
      el.removeEventListener("pointercancel", onLeave);
      el.removeEventListener("pointerleave", onLeave);
      document.removeEventListener("visibilitychange", onVis);
    };
  }, [scene, px, reduce, pour]);

  return (
    <div ref={wrap} className={`relative overflow-hidden ${pour ? "touch-none" : "touch-pan-y"} ${className}`}>
      <canvas ref={canvas} {...(label ? { role: "img", "aria-label": label } : { "aria-hidden": true })} className="absolute inset-0 size-full [image-rendering:pixelated]" />
      {children}
    </div>
  );
}
