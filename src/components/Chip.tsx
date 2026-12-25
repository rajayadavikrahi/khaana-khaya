import type { ReactNode } from "react";

/** Status chip. Mirchi is only for excuses, hara only for "eaten" (brand rule). */
type Tone = "neutral" | "haldi" | "mirchi" | "hara" | "ink";

const tones: Record<Tone, string> = {
  neutral: "border-line-strong text-fg-muted",
  haldi: "border-haldi bg-haldi text-ink",
  mirchi: "border-mirchi text-mirchi-text",
  hara: "border-hara text-hara-text",
  ink: "border-fg bg-fg text-bg",
};

export function Chip({ tone = "neutral", children, dot = false }: { tone?: Tone; children: ReactNode; dot?: boolean }) {
  return (
    <span className={`inline-flex items-center gap-1.5 border px-2 py-0.5 font-mono text-[0.6875rem] font-medium uppercase tracking-[0.08em] ${tones[tone]}`}>
      {dot && <span aria-hidden="true" className="size-1.5 rounded-full bg-current" />}
      {children}
    </span>
  );
}
