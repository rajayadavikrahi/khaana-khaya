import { useReducedMotion } from "motion/react";
import { useEffect, useRef, useState } from "react";

/**
 * The Bahana Meter as Mummy's face. Sach: she beams. A little bahana: one
 * eyebrow goes up. More: the frown. Full bahana: steam from her ears and the
 * chappal comes out. A chappal on the scale below marks the score.
 * `value` is the Prism excuse score (0..1), or null before anything is scored.
 */
const clamp01 = (x: number) => Math.min(1, Math.max(0, x));
const ease = (x: number) => x * x * (3 - 2 * x);
const seg = (v: number, a: number, b: number) => ease(clamp01((v - a) / (b - a)));
const bump = (v: number, c: number, w: number) => Math.max(0, 1 - Math.abs(v - c) / w);
const mix = (a: number, b: number, k: number) => a + (b - a) * k;

const SKIN = "#C68A5C";
const LINE = "#5B3420";
const HAIR = "#2A1A14";

export function MummyMeter({ value, label }: { value: number | null; label: string }) {
  const reduce = useReducedMotion() ?? false;
  const target = value ?? 0.32;
  const [v, setV] = useState(target);
  const [t, setT] = useState(0);
  const box = useRef<SVGSVGElement>(null);
  const shown = useRef(target);

  // The face eases toward the new score, and keeps a little life (blinks, steam) while on screen.
  useEffect(() => {
    if (reduce) {
      shown.current = target;
      setV(target);
      return;
    }
    let raf = 0;
    let visible = true;
    let last = 0;
    const io = new IntersectionObserver(([e]) => {
      visible = Boolean(e?.isIntersecting);
      if (visible && !raf) raf = requestAnimationFrame(loop);
    });
    const loop = (now: number) => {
      raf = 0;
      const dt = last ? Math.min(0.1, (now - last) / 1000) : 0;
      last = now;
      shown.current += (target - shown.current) * Math.min(1, dt * 3.5);
      setV(shown.current);
      setT(now / 1000);
      if (visible && !document.hidden) raf = requestAnimationFrame(loop);
    };
    if (box.current) io.observe(box.current);
    raf = requestAnimationFrame(loop);
    return () => {
      cancelAnimationFrame(raf);
      io.disconnect();
    };
  }, [target, reduce]);

  const waiting = value === null;
  const happy = waiting ? 0 : 1 - seg(v, 0.08, 0.25);
  const doubt = waiting ? 0 : bump(v, 0.4, 0.22);
  const anger = waiting ? 0 : seg(v, 0.45, 0.85);
  const fury = waiting ? 0 : seg(v, 0.78, 0.95);
  const chappal = waiting ? 0 : seg(v, 0.6, 0.85);
  const blink = !reduce && (t % 3.9 < 0.12 || (t + 1.7) % 6.1 < 0.12);
  const wobble = Math.sin(t * 14) * 8 * fury;
  const glance = waiting && !reduce ? Math.sin(t * 0.9) * 3 : 0;
  const shake = Math.sin(t * 22) * 1.6 * fury;

  const cx = 180 + shake;
  const cy = 128;
  // Brows: arched when happy, one up when doubtful, angry slant when cross.
  const browL = { y1: mix(-34, -24, anger) - happy * 4, y2: mix(-34, -18, anger) - happy * 6 };
  const browR = { y1: mix(-34, -18, anger) - happy * 6 - doubt * 10, y2: mix(-34, -24, anger) - happy * 4 - doubt * 8 };
  const eyeOpen = blink ? 0.08 : mix(1, 0.55, anger) * (1 - happy * 0.9);
  const mouthCurve = mix(16, -10, seg(v, 0.1, 0.7)) * (waiting ? 0.2 : 1);
  const shout = fury > 0.3 ? 6 + Math.abs(Math.sin(t * 9)) * 6 * fury : 0;
  const markerX = 50 + (waiting ? 0 : v) * 260;

  return (
    <svg ref={box} viewBox="0 0 360 330" className="block h-auto w-full" role="img" aria-label={label}>
      <defs>
        <radialGradient id="mm-glow" cx="50%" cy="45%" r="55%">
          <stop offset="0" stopColor={mix(0, 1, anger) > 0.5 ? "#FFD9CC" : "#FFF1DE"} />
          <stop offset="1" stopColor="#FFF1DE" stopOpacity={0} />
        </radialGradient>
        <linearGradient id="mm-scale" x1="0" x2="1">
          <stop offset="0" stopColor="#30A46C" />
          <stop offset="0.5" stopColor="#F5B400" />
          <stop offset="1" stopColor="#E5484D" />
        </linearGradient>
        <pattern id="mm-dots" width={7} height={7} patternUnits="userSpaceOnUse">
          <circle cx={3.5} cy={3.5} r={1.5} fill="#FF6600" />
        </pattern>
      </defs>

      {/* Halftone halo that turns red as she gets angry */}
      <circle cx={180} cy={132} r={118} fill="url(#mm-dots)" opacity={0.18 + anger * 0.25} />
      <circle cx={180} cy={132} r={118} fill="url(#mm-glow)" />
      {anger > 0 && <circle cx={180} cy={132} r={118} fill="#E5484D" opacity={anger * 0.1} />}

      {/* Shoulders: blouse and pallu */}
      <path d={`M${cx - 92} 262 Q${cx - 84} 206 ${cx - 30} 196 L${cx + 30} 196 Q${cx + 84} 206 ${cx + 92} 262 Z`} fill="#8B1E3F" stroke={LINE} strokeWidth={1.5} />
      <path d={`M${cx + 34} 196 Q${cx + 4} 226 ${cx - 54} 262 L${cx - 24} 262 Q${cx + 22} 232 ${cx + 60} 204 Z`} fill="#FF6600" stroke={LINE} strokeWidth={1.2} />
      <path d={`M${cx + 48} 200 Q${cx + 14} 230 ${cx - 40} 262`} stroke="#F5B400" strokeWidth={4} fill="none" />
      <rect x={cx - 12} y={176} width={24} height={24} fill="#B57A4E" />
      <path d={`M${cx - 18} 196 Q${cx} 218 ${cx + 18} 196`} stroke={HAIR} strokeWidth={1.6} fill="none" />
      <circle cx={cx} cy={214} r={3} fill="#E0A526" />

      {/* Bun and head */}
      <circle cx={cx - 46} cy={cy - 34} r={24} fill={HAIR} />
      <circle cx={cx - 50} cy={cy - 40} r={5} fill="#FFFFFF" opacity={0.85} />
      <ellipse cx={cx} cy={cy} rx={56} ry={62} fill={SKIN} stroke={LINE} strokeWidth={2} />
      {anger > 0 && <ellipse cx={cx} cy={cy + 6} rx={52} ry={56} fill="#E5484D" opacity={anger * 0.18} />}
      <path
        d={`M${cx - 57} ${cy - 2} C${cx - 60} ${cy - 66} ${cx - 18} ${cy - 76} ${cx} ${cy - 62} C${cx + 18} ${cy - 76} ${cx + 60} ${cy - 66} ${cx + 57} ${cy - 2} C${cx + 44} ${cy - 44} ${cx + 14} ${cy - 50} ${cx} ${cy - 50} C${cx - 14} ${cy - 50} ${cx - 44} ${cy - 44} ${cx - 57} ${cy - 2} Z`}
        fill={HAIR}
      />
      <line x1={cx} y1={cy - 62} x2={cx} y2={cy - 50} stroke="#D9381E" strokeWidth={3} strokeLinecap="round" />
      {/* Ears and jhumkas */}
      <ellipse cx={cx - 56} cy={cy + 4} rx={7} ry={11} fill="#B57A4E" />
      <ellipse cx={cx + 56} cy={cy + 4} rx={7} ry={11} fill="#B57A4E" />
      {[-1, 1].map((s) => (
        <g key={s} transform={`translate(${cx + s * 58} ${cy + 18}) rotate(${Math.sin(t * 3 + s) * 6 * (1 + fury)})`}>
          <line x1={0} y1={0} x2={0} y2={6} stroke="#E0A526" strokeWidth={1.5} />
          <path d="M-7 6 Q0 -2 7 6 L5 14 L-5 14 Z" fill="#E0A526" stroke="#B8861B" strokeWidth={0.8} />
          <circle cx={0} cy={16} r={1.8} fill="#D9381E" />
        </g>
      ))}

      {/* Brows */}
      <line x1={cx - 34} y1={cy + browL.y1} x2={cx - 10} y2={cy + browL.y2} stroke={HAIR} strokeWidth={4.5} strokeLinecap="round" />
      <line x1={cx + 10} y1={cy + browR.y2} x2={cx + 34} y2={cy + browR.y1} stroke={HAIR} strokeWidth={4.5} strokeLinecap="round" />
      {/* Eyes: happy arcs, open, or narrowed */}
      {[-1, 1].map((s) =>
        happy > 0.6 ? (
          <path key={s} d={`M${cx + s * 22 - 10} ${cy - 6} Q${cx + s * 22} ${cy - 16} ${cx + s * 22 + 10} ${cy - 6}`} stroke={HAIR} strokeWidth={3.4} fill="none" strokeLinecap="round" />
        ) : (
          <g key={s}>
            <ellipse cx={cx + s * 22} cy={cy - 6} rx={10} ry={Math.max(0.8, 8 * eyeOpen)} fill="#FFFFFF" stroke={LINE} strokeWidth={1} />
            {eyeOpen > 0.15 && <circle cx={cx + s * 22 + glance} cy={cy - 6} r={Math.min(4.6, 8 * eyeOpen * 0.7)} fill={HAIR} />}
          </g>
        ),
      )}
      {/* Bindi, nose and nose pin */}
      <circle cx={cx} cy={cy - 24} r={4.4} fill="#D9381E" />
      <path d={`M${cx} ${cy - 2} Q${cx + 7} ${cy + 14} ${cx - 2} ${cy + 16}`} stroke={LINE} strokeWidth={2} fill="none" strokeLinecap="round" />
      <circle cx={cx + 7} cy={cy + 13} r={2} fill="#E0A526" />
      {/* Cheeks when she's proud */}
      {happy > 0.2 &&
        [-1, 1].map((s) => <ellipse key={s} cx={cx + s * 34} cy={cy + 18} rx={10} ry={6} fill="#E86A5A" opacity={happy * 0.45} />)}
      {/* Mouth */}
      {shout > 0 ? (
        <ellipse cx={cx} cy={cy + 34} rx={13} ry={shout} fill="#6E1F1F" stroke={LINE} strokeWidth={1.5} />
      ) : (
        <path d={`M${cx - 18} ${cy + 32} Q${cx} ${cy + 32 + mouthCurve} ${cx + 18} ${cy + 32}`} stroke="#7A2626" strokeWidth={4} fill={happy > 0.5 ? "#7A2626" : "none"} strokeLinecap="round" />
      )}

      {/* Steam from her ears at full bahana */}
      {fury > 0 &&
        [-1, 1].map((s) =>
          [0, 1, 2].map((k) => {
            const ph = (t * 0.9 + k / 3) % 1;
            return (
              <circle
                key={`${s}-${k}`}
                cx={cx + s * (70 + ph * 34)}
                cy={cy - 6 - ph * 46}
                r={5 + ph * 9}
                fill="#FFFFFF"
                stroke="#FF8A2E"
                strokeWidth={1.6}
                opacity={(1 - ph) * fury}
              />
            );
          }),
        )}

      {/* The chappal comes out */}
      {chappal > 0.02 && (
        <path
          d={`M${cx + 84} 262 Q${cx + 96} ${mix(250, 170, chappal)} ${mix(318, 292, chappal) - 2} ${mix(330, 92, chappal) + 40}`}
          stroke={SKIN}
          strokeWidth={17}
          fill="none"
          strokeLinecap="round"
        />
      )}
      {chappal > 0.02 && (
        <path d={`M${cx + 84} 262 Q${cx + 92} ${mix(256, 214, chappal)} ${cx + 96} ${mix(250, 200, chappal)}`} stroke="#8B1E3F" strokeWidth={22} fill="none" strokeLinecap="round" />
      )}
      {chappal > 0.02 && (
        <g transform={`translate(${mix(318, 292, chappal)} ${mix(330, 92, chappal)}) rotate(${-20 + wobble})`}>
          <line x1={-6} y1={36} x2={0} y2={6} stroke={SKIN} strokeWidth={14} strokeLinecap="round" />
          <g>
            {[0, 1].map((i) => (
              <ellipse key={i} cx={-4} cy={38 - i * 5} rx={8.5} ry={2.4} fill="none" stroke={i ? "#C0392B" : "#E0A526"} strokeWidth={2} />
            ))}
          </g>
          <ellipse cx={0} cy={-18} rx={14} ry={30} fill="#8B4A23" stroke="#5B2E14" strokeWidth={2} />
          <ellipse cx={0} cy={-18} rx={10} ry={25} fill="#B5652F" />
          <path d="M-9 -30 Q0 -18 9 -30" stroke="#2A1A14" strokeWidth={3} fill="none" />
          <circle cx={0} cy={-38} r={2.2} fill="#2A1A14" />
          <ellipse cx={0} cy={2} rx={9} ry={7} fill={SKIN} stroke={LINE} strokeWidth={1.2} />
        </g>
      )}

      {/* While waiting: a question over her head */}
      {waiting && (
        <g transform={`translate(${cx + 70} ${cy - 76}) translate(0 ${reduce ? 0 : Math.sin(t * 2) * 3})`}>
          <circle r={18} fill="#FFFFFF" stroke="#FF6600" strokeWidth={2} />
          <text y={7} textAnchor="middle" fontSize={20} fontWeight={600} fill="#FF6600" fontFamily="inherit">
            ?
          </text>
        </g>
      )}

      {/* The scale, with a chappal marking the score */}
      <rect x={50} y={290} width={260} height={8} rx={4} fill="url(#mm-scale)" />
      {[0.25, 0.5, 0.75].map((k) => (
        <rect key={k} x={50 + k * 260 - 0.75} y={288} width={1.5} height={12} fill="#FFFFFF" opacity={0.9} />
      ))}
      <g transform={`translate(${markerX} 294)`} opacity={waiting ? 0.35 : 1}>
        <ellipse cx={0} cy={0} rx={8} ry={13} fill="#8B4A23" stroke="#FFFFFF" strokeWidth={2.4} transform="rotate(90)" />
        <path d="M-6 -3 Q0 3 -6 9" stroke="#2A1A14" strokeWidth={2} fill="none" transform="rotate(90) translate(0 -3)" />
      </g>
      <text x={50} y={320} fontSize={11} fontWeight={700} letterSpacing={1} fill="#1F7A4F" fontFamily="ui-monospace, monospace">
        ← SACH
      </text>
      <text x={310} y={320} fontSize={11} fontWeight={700} letterSpacing={1} fill="#C0262D" textAnchor="end" fontFamily="ui-monospace, monospace">
        BAHANA →
      </text>
    </svg>
  );
}
