import { useReducedMotion } from "motion/react";
import { useEffect, useRef, useState } from "react";
import { can3D } from "../three/lazy";
import type { StoryHandle } from "./storyScene";

/**
 * "The call", in 3D: Mummy in her kitchen calls her son, who hasn't eaten. He
 * dodges, she scolds, he eats. Three.js loads only when this section is near
 * the screen. Without WebGL (or with Save-Data) the same story shows as text.
 */
const lines = [
  { who: "mummy", from: 5.8, to: 7.4, hi: "खाना खाया?", en: "Did you eat?" },
  { who: "son", from: 7.4, to: 9.1, hi: "हाँ हाँ, खा लिया…", en: "Yes yes, I ate…" },
  { who: "mummy", from: 9.2, to: 12.1, hi: "झूठ! Plate दिखाओ, अभी।", en: "Liar. Show me your plate, now." },
  { who: "mummy", from: 13.2, to: 16.8, hi: "शाबाश! अब पानी भी।", en: "That's my boy. Now water too." },
] as const;

const chapters = [
  { start: 0, title: "Cold lunch", body: "1:47 pm. He's coding. The thali next to him is going cold." },
  { start: 3, title: "Mummy calls", body: "His phone rings. “Mummy (AI) is calling.”" },
  { start: 5.5, title: "The excuse", body: "“Haan haan, kha liya…” The Bahana Meter jumps to 88%." },
  { start: 9, title: "The scolding", body: "Her own scolding voice. “Plate dikhao, abhi.”" },
  { start: 12, title: "He eats", body: "Laptop away, thali closer. The meter falls to sach." },
] as const;

export function CallStory() {
  const reduce = useReducedMotion() ?? false;
  const section = useRef<HTMLElement>(null);
  const stage = useRef<HTMLDivElement>(null);
  const bubbleRefs = useRef<(HTMLDivElement | null)[]>([]);
  const meterFill = useRef<HTMLSpanElement>(null);
  const meterLabel = useRef<HTMLSpanElement>(null);
  const handle = useRef<StoryHandle | null>(null);
  const [mode, setMode] = useState<"waiting" | "3d" | "text">("waiting");
  const [beat, setBeat] = useState(0);
  const [playing, setPlaying] = useState(!reduce);

  useEffect(() => {
    if (!can3D()) {
      setMode("text");
      return;
    }
    const el = section.current;
    if (!el) return;
    let cancelled = false;
    let started = false;
    const start = () => {
      if (started) return;
      started = true;
      void import("./storyScene").then(({ mountStory }) => {
        const host = stage.current;
        if (cancelled || !host || !meterFill.current || !meterLabel.current) return;
        try {
          handle.current = mountStory(
            host,
            {
              bubbles: lines.flatMap((l, i) => {
                const b = bubbleRefs.current[i];
                return b ? [{ who: l.who, from: l.from, to: l.to, el: b }] : [];
              }),
              meterFill: meterFill.current,
              meterLabel: meterLabel.current,
              onBeat: setBeat,
            },
            { reducedMotion: reduce, onReady: () => setMode("3d") },
          );
        } catch {
          setMode("text");
        }
      });
    };
    // Load when the section comes within a screen of view.
    const io = new IntersectionObserver(([e]) => e?.isIntersecting && start(), { rootMargin: "600px 0px" });
    io.observe(el);
    return () => {
      cancelled = true;
      io.disconnect();
      handle.current?.dispose();
      handle.current = null;
    };
  }, [reduce]);

  const seek = (i: number) => {
    const c = chapters[i];
    if (!c) return;
    handle.current?.seek(c.start + 0.01);
    setBeat(i);
  };
  const togglePlay = () => {
    if (playing) handle.current?.pause();
    else handle.current?.play();
    setPlaying(!playing);
  };

  return (
    <section ref={section} id="story" aria-labelledby="story-title" className="bg-ink text-white">
      <div className="mx-auto max-w-6xl px-4 py-16 sm:px-6 md:py-24">
        <p className="text-small font-medium text-[#ffb37a]">The call</p>
        <h2 id="story-title" className="mt-2 max-w-[18ch] text-h2 font-light leading-[1.02] tracking-[-0.035em]">
          He said he ate. Mummy knew.
        </h2>
        <p className="mt-3 max-w-[52ch] text-white/75">An 18-second story of every Khaana Khaya call. Move your mouse to look around, or jump to a moment.</p>

        <div className="relative mt-8 overflow-hidden rounded-[2rem] bg-[radial-gradient(120%_90%_at_20%_10%,#5a2a3f_0%,#2a1838_45%,#14102a_100%)]">
          <div ref={stage} className="relative aspect-[4/5] w-full sm:aspect-[16/9]">
            {mode !== "3d" && (
              <ol className="absolute inset-0 z-10 grid content-center gap-3 p-6 sm:grid-cols-5 sm:p-8">
                {chapters.map((c, i) => (
                  <li key={c.title} className="rounded-2xl bg-white/10 p-4">
                    <p className="font-mono text-label text-[#ffb37a]">{i + 1}</p>
                    <p className="mt-1 text-lead">{c.title}</p>
                    <p className="mt-1 text-small text-white/75">{c.body}</p>
                  </li>
                ))}
              </ol>
            )}
            {lines.map((l, i) => (
              <div
                key={l.hi}
                ref={(el) => {
                  bubbleRefs.current[i] = el;
                }}
                aria-hidden="true"
                className={`pointer-events-none absolute left-0 top-0 z-10 max-w-[15rem] rounded-2xl px-4 py-2.5 opacity-0 shadow-lg transition-[opacity,transform] duration-200 ${
                  l.who === "mummy" ? "rounded-bl-sm bg-[#fff4e6] text-ink" : "rounded-br-sm bg-[#d9f3ef] text-ink"
                }`}
              >
                <p className="text-lead leading-snug" lang="hi">
                  {l.hi}
                </p>
                <p className="text-small text-ink/70">{l.en}</p>
              </div>
            ))}
            <div className={`absolute inset-x-4 bottom-4 z-10 flex flex-wrap items-center justify-between gap-3 ${mode === "3d" ? "" : "hidden"}`}>
              <p className="flex items-center gap-2 rounded-full bg-black/55 px-3 py-1.5 text-small backdrop-blur">
                <span className="relative h-1.5 w-20 overflow-hidden rounded-full bg-white/20" aria-hidden="true">
                  <span ref={meterFill} className="absolute inset-y-0 left-0 rounded-full transition-[width,background] duration-500" style={{ width: "0%" }} />
                </span>
                <span ref={meterLabel} aria-live="off">
                  Bahana Meter: waiting
                </span>
              </p>
              <button type="button" onClick={togglePlay} className="rounded-full bg-black/55 px-4 py-1.5 text-small backdrop-blur hover:bg-black/70" aria-pressed={!playing}>
                {playing ? "Pause" : "Play"}
              </button>
            </div>
          </div>
        </div>

        {mode === "3d" && (
          <ol className="mt-4 grid gap-2 sm:grid-cols-5" aria-label="Moments in the story">
            {chapters.map((c, i) => (
              <li key={c.title}>
                <button
                  type="button"
                  onClick={() => seek(i)}
                  aria-current={beat === i ? "step" : undefined}
                  className={`w-full rounded-2xl border p-3 text-left transition-colors ${beat === i ? "border-[#ff6600] bg-white/10" : "border-white/15 hover:border-white/40"}`}
                >
                  <span className="block font-mono text-label text-[#ffb37a]">{i + 1}</span>
                  <span className="block">{c.title}</span>
                  <span className="mt-0.5 block text-small text-white/70">{c.body}</span>
                </button>
              </li>
            ))}
          </ol>
        )}
        <p className="sr-only" aria-live="polite">
          {chapters[beat]?.title}: {chapters[beat]?.body}
        </p>
      </div>
    </section>
  );
}
