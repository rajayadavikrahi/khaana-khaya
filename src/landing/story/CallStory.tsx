import { useReducedMotion } from "motion/react";
import { useEffect, useRef, useState } from "react";
import { beats, DURATION, lines, Scene } from "./Scene";

/**
 * "The call": Mummy in her kitchen calls her son, who hasn't eaten. He dodges,
 * she scolds, he eats. An illustrated SVG scene driven by one clock, with the
 * five moments on the left. Runs only while on screen.
 */
const chapters = [
  { title: "Cold lunch", body: "1:47 pm. He's coding. The thali beside him has gone cold." },
  { title: "Mummy calls", body: "His phone rings: Mummy (AI) is calling." },
  { title: "The excuse", body: "“Haan haan, kha liya…” The thali meter swings to bahana." },
  { title: "The scolding", body: "Her finger wags, in her own scolding voice: “Plate dikhao, abhi.”" },
  { title: "He eats", body: "Laptop shut, thali closer. The needle falls back to sach." },
] as const;

/** Where each person's bubble sits, as a share of the scene. */
const bubbleAt = { mummy: "left-[2%] top-[3%] sm:left-[3%] sm:top-[9%]", son: "right-[2%] top-[3%] sm:right-[3%] sm:top-[9%]" } as const;

const starts: readonly number[] = beats;
const progress = (t: number, i: number) => {
  const a = starts[i] ?? 0;
  const b = starts[i + 1] ?? DURATION;
  return Math.min(100, ((t - a) / (b - a)) * 100);
};

export function CallStory() {
  const reduce = useReducedMotion() ?? false;
  const box = useRef<HTMLDivElement>(null);
  const [t, setT] = useState(reduce ? 10.2 : 0);
  const [playing, setPlaying] = useState(!reduce);
  const [visible, setVisible] = useState(false);

  useEffect(() => {
    const el = box.current;
    if (!el) return;
    const io = new IntersectionObserver(([e]) => setVisible(Boolean(e?.isIntersecting)), { rootMargin: "100px 0px" });
    io.observe(el);
    return () => io.disconnect();
  }, []);

  useEffect(() => {
    if (!playing || !visible) return;
    let raf = 0;
    let last = 0;
    let pending = 0;
    const loop = (now: number) => {
      pending += last ? Math.min(0.1, (now - last) / 1000) : 0;
      last = now;
      // About 30 frames a second: smooth enough, light on phones.
      if (pending >= 0.033) {
        const step = pending;
        pending = 0;
        setT((x) => (x + step) % DURATION);
      }
      raf = requestAnimationFrame(loop);
    };
    raf = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(raf);
  }, [playing, visible]);

  let beat = 0;
  beats.forEach((b, i) => {
    if (t >= b) beat = i;
  });

  const seek = (i: number) => {
    setT((starts[i] ?? 0) + ([0.4, 1.2, 2.4, 1.2, 2.6][i] ?? 0));
  };

  return (
    <section id="story" aria-labelledby="story-title" className="bg-surface">
      <div className="mx-auto grid max-w-6xl items-center gap-8 px-4 py-14 sm:px-6 md:py-20 lg:grid-cols-[minmax(0,5fr)_minmax(0,7fr)] lg:gap-12">
        <div>
          <p className="text-small font-medium text-accent-text">The call</p>
          <h2 id="story-title" className="mt-2 max-w-[14ch] text-h2 font-light leading-[1.02] tracking-[-0.035em]">
            He said he ate. Mummy knew.
          </h2>
          <p className="mt-3 max-w-[44ch] text-fg-muted">What one {DURATION}-second call looks like. Tap a moment to jump to it.</p>
          <ol className="mt-6 grid gap-1.5" aria-label="Moments in the call">
            {chapters.map((c, i) => (
              <li key={c.title}>
                <button
                  type="button"
                  onClick={() => seek(i)}
                  aria-current={beat === i ? "step" : undefined}
                  className={`relative flex w-full gap-4 rounded-xl px-3 py-2.5 text-left transition-colors ${beat === i ? "bg-bg shadow-[0_1px_0_rgba(0,0,0,0.04),0_8px_24px_-12px_rgba(255,102,0,0.35)]" : "hover:bg-bg/60"}`}
                >
                  <span
                    aria-hidden="true"
                    className={`mt-0.5 grid size-6 shrink-0 place-items-center rounded-full border text-[0.75rem] tabular-nums transition-colors ${beat === i ? "border-brand bg-brand text-ink" : beat > i ? "border-fg/40 text-fg" : "border-line-strong text-fg-muted"}`}
                  >
                    {i + 1}
                  </span>
                  <span>
                    <span className={`block font-medium ${beat === i ? "" : "text-fg/80"}`}>{c.title}</span>
                    <span className="block text-small text-fg-muted">{c.body}</span>
                    {beat === i && playing && (
                      <span aria-hidden="true" className="mt-2 block h-0.5 w-full overflow-hidden rounded-full bg-line">
                        <span className="block h-full bg-brand" style={{ width: `${progress(t, i)}%` }} />
                      </span>
                    )}
                  </span>
                </button>
              </li>
            ))}
          </ol>
        </div>

        <figure className="order-first lg:order-none">
          <div ref={box} className="relative overflow-hidden rounded-2xl border border-line bg-bg shadow-[0_30px_80px_-40px_rgba(255,102,0,0.45)]">
            <Scene t={t} />
            {lines.map((l) => {
              const on = t >= l.from && t < l.to;
              return (
                <div
                  key={l.hi}
                  aria-hidden="true"
                  className={`pointer-events-none absolute max-w-[38%] rounded-lg px-2 py-1 sm:max-w-[44%] sm:rounded-xl sm:px-3 sm:py-2 text-ink shadow-lg transition-[opacity,transform] duration-300 sm:px-4 sm:py-2.5 ${bubbleAt[l.who]} ${
                    l.who === "mummy" ? "rounded-bl-sm bg-white" : "rounded-br-sm bg-[#FFD9BD]"
                  } ${on ? "translate-y-0 opacity-100" : "translate-y-1.5 opacity-0"}`}
                >
                  <p className="text-[0.75rem] leading-snug sm:text-lead" lang="hi">
                    {l.hi}
                  </p>
                  <p className="hidden text-small text-ink/65 sm:block">{l.en}</p>
                </div>
              );
            })}
            <button
              type="button"
              onClick={() => setPlaying(!playing)}
              aria-pressed={!playing}
              className="absolute bottom-3 right-3 min-h-9 rounded-full bg-ink/75 px-4 text-small text-white backdrop-blur hover:bg-ink"
            >
              {playing ? "Pause" : "Play"}
            </button>
          </div>
          <figcaption className="sr-only">Mummy in her kitchen calls her son in his hostel room. He says he has eaten, she scolds him, and he eats.</figcaption>
        </figure>
        <p className="sr-only" aria-live="polite">
          {chapters[beat]?.title}: {chapters[beat]?.body}
        </p>
      </div>
    </section>
  );
}
