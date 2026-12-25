import { motion, useReducedMotion } from "motion/react";
import { useId } from "react";

/**
 * The Bahana Meter: a steel thali with a needle that swings from "Sach" (truth)
 * to "Bahana" (excuse). `value` is 0..1, or null before anything is measured.
 * Just for fun, not a lie detector.
 */
type Props = {
  value: number | null;
  size?: number;
  /** Shown under the needle; defaults to the percentage. */
  caption?: string;
  className?: string;
  showLabels?: boolean;
};

const cx = 100;
const cy = 112;
const r = 60;

function polar(angleDeg: number, radius: number): [number, number] {
  const a = (angleDeg * Math.PI) / 180;
  return [cx + radius * Math.cos(a), cy + radius * Math.sin(a)];
}

/** Arc from fraction a to b of the gauge (0 = Sach on the left, 1 = Bahana on the right). */
function arcPath(a: number, b: number, radius: number): string {
  const [x1, y1] = polar(180 + a * 180, radius);
  const [x2, y2] = polar(180 + b * 180, radius);
  return `M ${x1} ${y1} A ${radius} ${radius} 0 0 1 ${x2} ${y2}`;
}

export function ThaliMeter({ value, size = 200, caption, className, showLabels = true }: Props) {
  const id = useId();
  const reduce = useReducedMotion();
  const v = value === null ? 0 : Math.min(1, Math.max(0, value));
  const angle = -90 + v * 180;
  const pct = Math.round(v * 100);
  const high = value !== null && v >= 0.7;
  const ticks = Array.from({ length: 11 }, (_, i) => i / 10);

  return (
    <svg
      viewBox="0 0 200 200"
      width={size}
      height={size}
      className={className}
      role="meter"
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={value === null ? 0 : pct}
      aria-valuetext={value === null ? "Bahana Meter, nothing measured yet" : `${pct}% bahana`}
      aria-label="Bahana Meter"
    >
      <defs>
        <linearGradient id={`${id}-rim`} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#F7F8F9" />
          <stop offset="0.45" stopColor="#D5D9DE" />
          <stop offset="0.55" stopColor="#EEF0F2" />
          <stop offset="1" stopColor="#B9BEC5" />
        </linearGradient>
        <radialGradient id={`${id}-well`} cx="0.45" cy="0.4" r="0.7">
          <stop offset="0" stopColor="#F1F2F4" />
          <stop offset="1" stopColor="#DADDE1" />
        </radialGradient>
      </defs>

      {/* Thali: rim, highlight, well */}
      <circle cx="100" cy="100" r="97" fill={`url(#${id}-rim)`} stroke="#AEB3BA" strokeWidth="1" />
      <circle cx="100" cy="100" r="86" fill="none" stroke="#FFFFFF" strokeOpacity="0.7" strokeWidth="1.5" />
      <circle cx="100" cy="100" r="80" fill={`url(#${id}-well)`} stroke="#B9BEC5" strokeWidth="1" />

      {/* Gauge: rice-grain ticks, a mirchi zone for likely excuses */}
      <path d={arcPath(0.7, 1, r + 9)} fill="none" stroke="#D92D20" strokeWidth="5" strokeLinecap="butt" opacity="0.9" />
      {ticks.map((t) => {
        const major = Math.round(t * 10) % 5 === 0;
        const [x1, y1] = polar(180 + t * 180, r + 3);
        const [x2, y2] = polar(180 + t * 180, major ? r - 9 : r - 5);
        return <line key={t} x1={x1} y1={y1} x2={x2} y2={y2} stroke="#5B616A" strokeWidth={major ? 2 : 1.2} strokeLinecap="round" />;
      })}

      {showLabels && (
        <g fontFamily="var(--font-mono)" fontSize="9" fontWeight="600" fill="#3A3F46" letterSpacing="0.06em">
          <text x={cx - r - 4} y={cy + 16} textAnchor="middle">SACH</text>
          <text x={cx + r + 4} y={cy + 16} textAnchor="middle">BAHANA</text>
        </g>
      )}

      {/* Needle */}
      <motion.g
        initial={false}
        animate={{ rotate: angle }}
        transition={reduce ? { duration: 0 } : { type: "spring", stiffness: 140, damping: 11, mass: 0.9 }}
        style={{ originX: `${cx}px`, originY: `${cy}px`, transformBox: "view-box" }}
      >
        <path d={`M ${cx - 3.2} ${cy} L ${cx} ${cy - r + 4} L ${cx + 3.2} ${cy} Z`} fill={value === null ? "#8A9099" : "#111214"} />
      </motion.g>
      <circle cx={cx} cy={cy} r="7" fill="#F5B400" stroke="#111214" strokeWidth="1.5" />

      {/* Reading, in a small katori */}
      <circle cx="100" cy="152" r="21" fill="#EDEFF1" stroke="#B9BEC5" strokeWidth="1" />
      <text
        x="100"
        y="158"
        textAnchor="middle"
        fontFamily="var(--font-sans)"
        fontSize={caption ? 11 : 17}
        fontWeight="600"
        fill={high ? "#B42318" : "#111214"}
      >
        {caption ?? (value === null ? "–" : `${pct}%`)}
      </text>
    </svg>
  );
}
