import { useReducedMotion } from "motion/react";
import { useEffect, useRef } from "react";

/**
 * A large halftone cloud behind the product window: dots grow toward the
 * edges and the bottom, with a slow organic edge that drifts and parts around
 * the cursor. Decorative. Pauses off-screen, draws once for reduced motion,
 * and runs at 30 fps so it stays cheap on phones.
 */
export function HalftoneField({ className = "" }: { className?: string }) {
  const ref = useRef<HTMLCanvasElement>(null);
  const reduce = useReducedMotion() ?? false;

  useEffect(() => {
    const canvas = ref.current;
    const g = canvas?.getContext("2d");
    if (!canvas || !g) return;
    let w = 0;
    let h = 0;
    let dpr = 1;
    let raf = 0;
    let last = 0;
    let visible = true;
    let color = "#FF6600";
    const mouse = { x: -9999, y: -9999 };

    const readColor = () => {
      color = getComputedStyle(canvas).color || "#FF6600";
    };
    const smooth = (a: number, b: number, x: number) => {
      const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
      return t * t * (3 - 2 * t);
    };
    // Cheap layered waves: enough to give the cloud an organic, moving edge.
    const noise = (x: number, y: number, t: number) =>
      (Math.sin(x * 2.1 + t * 0.35 + Math.sin(y * 1.7 - t * 0.2) * 1.4) +
        Math.sin(y * 3.3 - t * 0.27 + Math.sin(x * 2.9 + t * 0.15)) * 0.6 +
        Math.sin((x + y) * 5.2 + t * 0.5) * 0.25) /
      1.85;

    const resize = () => {
      dpr = Math.min(window.devicePixelRatio || 1, 2);
      w = canvas.clientWidth;
      h = canvas.clientHeight;
      canvas.width = Math.round(w * dpr);
      canvas.height = Math.round(h * dpr);
      readColor();
      draw(performance.now());
    };

    const draw = (now: number) => {
      g.setTransform(dpr, 0, 0, dpr, 0, 0);
      g.clearRect(0, 0, w, h);
      g.fillStyle = color;
      const narrow = w < 640;
      const spacing = narrow ? 9 : 11;
      const t = reduce ? 0 : now / 1000;
      for (let y = spacing / 2; y < h; y += spacing) {
        const v = y / h;
        for (let x = spacing / 2; x < w; x += spacing) {
          const u = x / w;
          // Heavier at the sides and toward the bottom, empty in the top middle.
          const side = 1 - smooth(0.0, narrow ? 0.5 : 0.34, Math.min(u, 1 - u));
          const base = side * (0.25 + 0.95 * smooth(0.0, 0.9, v)) + smooth(0.72, 1.0, v) * 0.75;
          const field = base + noise(u * 3.2, v * 2.4, t) * 0.32 - 0.22;
          if (field <= 0.04) continue;
          const md = Math.hypot(x - mouse.x, y - mouse.y);
          const push = md < 110 ? 1 - md / 110 : 0;
          const r = (spacing / 2.05) * Math.min(1, field) ** 0.85 * (1 - push * 0.9);
          if (r < 0.45) continue;
          g.beginPath();
          g.arc(x, y, r, 0, Math.PI * 2);
          g.fill();
        }
      }
    };

    const loop = (now: number) => {
      raf = 0;
      if (now - last > 32) {
        last = now;
        draw(now);
      }
      if (!reduce && visible && !document.hidden) raf = requestAnimationFrame(loop);
    };
    const kick = () => {
      if (!raf && visible) raf = requestAnimationFrame(loop);
    };
    const onMove = (e: PointerEvent) => {
      const r = canvas.getBoundingClientRect();
      mouse.x = e.clientX - r.left;
      mouse.y = e.clientY - r.top;
      if (reduce) draw(performance.now());
    };
    const io = new IntersectionObserver(([e]) => {
      visible = Boolean(e?.isIntersecting);
      kick();
    });
    io.observe(canvas);
    const ro = new ResizeObserver(resize);
    ro.observe(canvas);
    // Theme changes swap the dot colour.
    const mo = new MutationObserver(() => {
      readColor();
      draw(performance.now());
    });
    mo.observe(document.documentElement, { attributes: true, attributeFilter: ["data-theme", "class"] });
    window.addEventListener("pointermove", onMove, { passive: true });
    document.addEventListener("visibilitychange", kick);
    resize();
    kick();
    return () => {
      cancelAnimationFrame(raf);
      io.disconnect();
      ro.disconnect();
      mo.disconnect();
      window.removeEventListener("pointermove", onMove);
      document.removeEventListener("visibilitychange", kick);
    };
  }, [reduce]);

  return <canvas ref={ref} aria-hidden="true" className={`pointer-events-none text-[#FF6600] dark:text-[#c2410c] ${className}`} />;
}
