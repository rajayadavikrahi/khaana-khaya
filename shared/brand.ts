/**
 * The brand mark: a katori whose steam rises as a question mark. "Khaana khaya?"
 * in one picture. Drawn on a 64 x 64 grid. Shared by the React logo, the
 * favicon and the app icons (scripts/make-icons.ts), so they never drift apart.
 */
export const brand = {
  orange: "#FF6600",
  ink: "#17120E",
  /** Rim of the katori. */
  rim: { x: 9, y: 36, w: 46, h: 5, r: 2.5 },
  /** Bowl: a half ellipse under the rim. */
  bowl: "M12 40.5 A20 15 0 0 0 52 40.5 Z",
  /** Steam that curls into a question mark. */
  steam: "M23.5 17.5 C23.5 11.5 27.5 7.5 32.5 7.5 C37.5 7.5 41 11 41 15.5 C41 20 37.5 21.8 35 23.4 C33.4 24.5 32.5 25.6 32.5 27.5",
  steamWidth: 5.2,
  dot: { cx: 32.5, cy: 31.6, r: 2.9 },
} as const;

/** SVG markup for scripts and static files. shape: rounded square, circle, or no background. */
export function brandSvg(opts: { shape?: "square" | "circle" | "none"; fg?: string; bg?: string; size?: number | string } = {}): string {
  const { shape = "square", fg = brand.ink, bg = brand.orange, size = "100%" } = opts;
  const back = shape === "none" ? "" : `<rect width="64" height="64" rx="${shape === "circle" ? 32 : 15}" fill="${bg}"/>`;
  const { rim, dot } = brand;
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64" width="${size}" height="${size}">${back}<rect x="${rim.x}" y="${rim.y}" width="${rim.w}" height="${rim.h}" rx="${rim.r}" fill="${fg}"/><path d="${brand.bowl}" fill="${fg}"/><path d="${brand.steam}" fill="none" stroke="${fg}" stroke-width="${brand.steamWidth}" stroke-linecap="round" stroke-linejoin="round"/><circle cx="${dot.cx}" cy="${dot.cy}" r="${dot.r}" fill="${fg}"/></svg>`;
}
