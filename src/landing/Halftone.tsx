import { useReducedMotion } from "motion/react";
import { useEffect, useRef } from "react";

/**
 * Halftone dot clusters that breathe and part around the cursor. Decorative;
 * pauses when off-screen, and holds still for reduced motion.
 */
export function Halftone({ className = "", anchors, color = "#2E3BE0", spacing = 11 }: { className?: string; anchors: [number, number, number][]; color?: string; spacing?: number }) {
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
    let visible = true;
    const mouse = { x: -9999, y: -9999 };
    const resize = () => {
      dpr = Math.min(window.devicePixelRatio || 1, 2);
      w = canvas.clientWidth;
      h = canvas.clientHeight;
      canvas.width = Math.round(w * dpr);
      canvas.height = Math.round(h * dpr);
      draw(performance.now());
    };
    const draw = (now: number) => {
      g.setTransform(dpr, 0, 0, dpr, 0, 0);
      g.clearRect(0, 0, w, h);
      g.fillStyle = color;
      const t = reduce ? 0 : now / 1000;
      for (let y = spacing / 2; y < h; y += spacing) {
        for (let x = spacing / 2; x < w; x += spacing) {
          let field = 0;
          for (const [ax, ay, ar] of anchors) {
            const dx = x - ax * w;
            const dy = y - ay * h;
            const d = Math.sqrt(dx * dx + dy * dy) / (ar * Math.min(w, h));
            field = Math.max(field, 1 - d);
          }
          if (field <= 0) continue;
          const wave = 0.75 + 0.25 * Math.sin(t * 1.6 + x * 0.045 + y * 0.03);
          const md = Math.hypot(x - mouse.x, y - mouse.y);
          const push = md < 90 ? 1 - md / 90 : 0;
          const r = (spacing / 2.2) * Math.min(1, field * 1.3) * wave * (1 - push * 0.85);
          if (r < 0.35) continue;
          g.beginPath();
          g.arc(x, y, r, 0, Math.PI * 2);
          g.fill();
        }
      }
    };
    const loop = (now: number) => {
      raf = 0;
      draw(now);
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
    window.addEventListener("pointermove", onMove, { passive: true });
    document.addEventListener("visibilitychange", kick);
    resize();
    kick();
    return () => {
      cancelAnimationFrame(raf);
      io.disconnect();
      ro.disconnect();
      window.removeEventListener("pointermove", onMove);
      document.removeEventListener("visibilitychange", kick);
    };
  }, [anchors, color, reduce, spacing]);

  return <canvas ref={ref} aria-hidden="true" className={`pointer-events-none ${className}`} />;
}
