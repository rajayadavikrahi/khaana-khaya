/** Phone sizes in CSS pixels, shared by the flat phone and the Three.js one. */
export const SCREEN = { w: 368, h: 796, r: 52 } as const;
export const BODY = { w: SCREEN.w + 26, h: SCREEN.h + 26, r: 62, depth: 18, bevel: 6 } as const;
/** Room around the phone: height and width multipliers. */
export const FIT = { h: 1.08, w: 1.12 } as const;

/** calm: during a call the phone stops swaying and barely tilts, so buttons stay put. */
export type PhoneHandle = { setRinging(r: boolean): void; setCalm(c: boolean): void; dispose(): void };
