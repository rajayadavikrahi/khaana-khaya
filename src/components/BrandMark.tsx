import { brand } from "../../shared/brand";

/** Brand mark: a katori whose steam rises as a question mark. Decorative. */
export function BrandMark({ size = 28, shape = "square" }: { size?: number; shape?: "square" | "circle" }) {
  const { rim, dot } = brand;
  return (
    <svg viewBox="0 0 64 64" width={size} height={size} aria-hidden="true" focusable="false" className="shrink-0">
      <rect width="64" height="64" rx={shape === "circle" ? 32 : 15} fill={brand.orange} />
      <rect x={rim.x} y={rim.y} width={rim.w} height={rim.h} rx={rim.r} fill={brand.ink} />
      <path d={brand.bowl} fill={brand.ink} />
      <path d={brand.steam} fill="none" stroke={brand.ink} strokeWidth={brand.steamWidth} strokeLinecap="round" strokeLinejoin="round" />
      <circle cx={dot.cx} cy={dot.cy} r={dot.r} fill={brand.ink} />
    </svg>
  );
}
