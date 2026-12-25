import { useReducedMotion } from "motion/react";
import { useEffect, useRef, useState } from "react";
import { beats, DURATION, type EtchHandle } from "./etching";

/**
 * "The call": Mummy in her kitchen calls her son, who hasn't eaten. He dodges,
 * she scolds, he eats. Drawn as a moving engraving on a 2D canvas, with the
 * five moments on the left. Starts when it comes near the screen.
 */
const lines = [
  { who: "mummy", from: 5.8, to: 7.4, hi: "खाना खाया?", en: "Did you eat?" },
  { who: "son", from: 7.4, to: 9.1, hi: "हाँ हाँ, खा लिया…", en: "Yes yes, I ate…" },
  { who: "mummy", from: 9.2, to: 12.1, hi: "झूठ! Plate दिखाओ, अभी।", en: "Liar. Show me your plate, now." },
  { who: "mummy", from: 13.2, to: 16.8, hi: "शाबाश! अब पानी भी।", en: "That's my boy. Now water too." },
] as const;

const chapters = [
  { title: "Cold lunch", body: "1:47 pm. He's coding. The thali beside him has gone cold." },
  { title: "Mummy calls", body: "His phone rings: Mummy (AI) is calling." },
  { title: "The excuse", body: "“Haan haan, kha liya…” The Bahana Meter jumps to 88%." },
  { title: "The scolding", body: "In her own scolding voice: “Plate dikhao, abhi.”" },
  { title: "He eats", body: "Laptop shut, thali closer. The meter falls back to sach." },
] as const;

export function CallStory() {
  const reduce = useReducedMotion() ?? false;
  const section = useRef<HTMLElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const bubbleRefs = useRef<(HTMLDivElement | null)[]>([]);
  const meterFill = useRef<HTMLSpanElement>(null);
  const meterLabel = useRef<HTMLSpanElement>(null);
  const handle = useRef<EtchHandle | null>(null);
  const [beat, setBeat] = useState(0);
  const [playing, setPlaying] = useState(!reduce);

  useEffect(() => {
    const el = section.current;
    if (!el) return;
    let cancelled = false;
    let started = false;
    const start = () => {
      if (started) return;
      started = true;
      void import("./etching").then(({ mountEtching }) => {
        const c = canvas.current;
        if (cancelled || !c || !meterFill.current || !meterLabel.current) return;
        try {
          handle.current = mountEtching(
            c,
            {
              bubbles: lines.flatMap((l, i) => {
                const b = bubbleRefs.current[i];
                return b ? [{ from: l.from, to: l.to, el: b }] : [];
              }),
              meterFill: meterFill.current,
              meterLabel: meterLabel.current,
              onBeat: setBeat,
            },
            // With reduced motion: one still frame, the scolding.
            { reducedMotion: reduce, startAt: reduce ? 10.2 : 0 },
          );
        } catch {
          // No 2D canvas: the steps on the left still tell the story.
        }
      });
    };
    const io = new IntersectionObserver(([e]) => e?.isIntersecting && start(), { rootMargin: "400px 0px" });
    io.observe(el);
    return () => {
      cancelled = true;
      io.disconnect();
      handle.current?.dispose();
      handle.current = null;
    };
  }, [reduce]);

  const seek = (i: number) => {
    handle.current?.seek((beats[i] ?? 0) + (i === 3 ? 1.2 : i === 2 ? 2.4 : i === 4 ? 2.2 : 0.4));
    setBeat(i);
  };
  const togglePlay = () => {
    if (playing) handle.current?.pause();
    else handle.current?.play();
    setPlaying(!playing);
  };

  return (
    <section ref={section} id="story" aria-labelledby="story-title" className="bg-ink text-white">
      <div className="mx-auto grid max-w-6xl items-center gap-8 px-4 py-14 sm:px-6 md:py-20 lg:grid-cols-[minmax(0,5fr)_minmax(0,7fr)] lg:gap-12">
        <div>
          <p className="text-small font-medium text-[#ffb37a]">The call</p>
          <h2 id="story-title" className="mt-2 max-w-[14ch] text-h2 font-light leading-[1.02] tracking-[-0.035em]">
            He said he ate. Mummy knew.
          </h2>
          <p className="mt-3 max-w-[44ch] text-white/75">What one {DURATION}-second call looks like. Tap a moment to jump to it.</p>
          <ol className="mt-6 grid gap-1.5" aria-label="Moments in the call">
            {chapters.map((c, i) => (
              <li key={c.title}>
                <button
                  type="button"
                  onClick={() => seek(i)}
                  aria-current={beat === i ? "step" : undefined}
                  className={`group relative flex w-full gap-4 rounded-xl px-3 py-2.5 text-left transition-colors ${beat === i ? "bg-white/[0.08]" : "hover:bg-white/[0.04]"}`}
                >
                  <span
                    aria-hidden="true"
                    className={`mt-1 grid size-6 shrink-0 place-items-center rounded-full border text-[0.75rem] tabular-nums transition-colors ${beat === i ? "border-[#ff6600] bg-[#ff6600] text-ink" : beat > i ? "border-white/50 text-white/80" : "border-white/25 text-white/55"}`}
                  >
                    {i + 1}
                  </span>
                  <span>
                    <span className={`block font-medium ${beat === i ? "text-white" : "text-white/80"}`}>{c.title}</span>
                    <span className={`block text-small ${beat === i ? "text-white/80" : "text-white/55"}`}>{c.body}</span>
                  </span>
                </button>
              </li>
            ))}
          </ol>
        </div>

        <figure className="order-first lg:order-none">
          <div className="relative overflow-hidden rounded-2xl bg-[#17120E] ring-1 ring-white/10">
            <canvas ref={canvas} aria-hidden="true" className="block aspect-[4/3] w-full" />
            {lines.map((l, i) => (
              <div
                key={l.hi}
                ref={(el) => {
                  bubbleRefs.current[i] = el;
                }}
                aria-hidden="true"
                style={{ opacity: 0 }}
                className={`pointer-events-none absolute top-[5%] max-w-[46%] rounded-xl px-3 py-2 text-ink shadow-lg transition-[opacity,transform] duration-300 sm:px-4 sm:py-2.5 ${
                  l.who === "mummy" ? "left-[4%] rounded-bl-sm bg-[#FFF4E6]" : "right-[4%] rounded-br-sm bg-[#FFD9BD]"
                }`}
              >
                <p className="text-small leading-snug sm:text-lead" lang="hi">
                  {l.hi}
                </p>
                <p className="text-[0.75rem] text-ink/70 sm:text-small">{l.en}</p>
              </div>
            ))}
            <div className="absolute inset-x-3 bottom-3 flex items-center justify-between gap-2">
              <p className="flex items-center gap-2 rounded-full bg-black/60 px-3 py-1.5 text-[0.75rem] backdrop-blur sm:text-small">
                <span className="relative h-1.5 w-14 overflow-hidden rounded-full bg-white/20 sm:w-20" aria-hidden="true">
                  <span ref={meterFill} className="absolute inset-y-0 left-0 rounded-full transition-[width,background] duration-500" style={{ width: "2%" }} />
                </span>
                <span ref={meterLabel}>Bahana Meter: waiting</span>
              </p>
              <button type="button" onClick={togglePlay} className="min-h-9 rounded-full bg-black/60 px-4 text-small backdrop-blur hover:bg-black/75" aria-pressed={!playing}>
                {playing ? "Pause" : "Play"}
              </button>
            </div>
          </div>
          <figcaption className="sr-only">
            An engraved animation: Mummy in her kitchen calls her son in his hostel room. He says he has eaten, she scolds him, and he eats.
          </figcaption>
        </figure>
        <p className="sr-only" aria-live="polite">
          {chapters[beat]?.title}: {chapters[beat]?.body}
        </p>
      </div>
    </section>
  );
}
