import { motion, useReducedMotion } from "motion/react";
import { useRef } from "react";
import { limits } from "../../config/limits";
import { BrandMark } from "../components/BrandMark";
import { ThemeToggle } from "../components/ThemeToggle";
import { Halftone } from "./Halftone";
import { HeroWindow } from "./HeroWindow";
import { useSignedIn } from "../lib/useSignedIn";
import { PixelFooter, PixelSections } from "./PixelSections";

const ease = [0.16, 1, 0.3, 1] as const;

/* Halftone cluster positions: [x, y, radius] as fractions of the canvas. Module-level so they stay stable. */
const heroLeft: [number, number, number][] = [
  [0.05, 0.55, 0.5],
  [0.25, 0.95, 0.3],
];
const heroRight: [number, number, number][] = [
  [0.95, 0.35, 0.5],
  [0.7, 0.9, 0.28],
];

export function LandingPage() {
  const answerRef = useRef<HTMLButtonElement>(null);
  const windowRef = useRef<HTMLDivElement>(null);
  const reduce = useReducedMotion() ?? false;
  const signedIn = useSignedIn();

  const goToCall = () => {
    windowRef.current?.scrollIntoView({ behavior: reduce ? "auto" : "smooth", block: "center" });
    window.setTimeout(() => answerRef.current?.focus({ preventScroll: true }), 500);
  };

  const words = ["Khaana", "khaya?"];

  return (
    <div className="bg-bg text-fg">
      <a href="#main" className="skip-link">
        Skip to content
      </a>

      <header className="sticky top-0 z-30 border-b border-line/70 bg-bg/80 backdrop-blur-md">
        <nav aria-label="Main" className="mx-auto flex max-w-6xl items-center justify-between gap-3 px-4 py-3 sm:px-6">
          <a href="/" className="flex items-center gap-2.5 text-lg font-medium tracking-[-0.01em]">
            <BrandMark size={28} />
            <span>Khaana Khaya?</span>
          </a>
          <ul className="hidden items-center gap-7 text-[0.9375rem] text-fg-muted md:flex">
            <li><a className="hover:text-fg" href="#rules">The rules</a></li>
            <li><a className="hover:text-fg" href="#how">How it works</a></li>
            <li><a className="hover:text-fg" href="#voice">Her voice</a></li>
            <li><a className="hover:text-fg" href="#plans">Plans</a></li>
            <li><a className="hover:text-fg" href="#faq">FAQ</a></li>
            <li><a className="hover:text-fg" href="/docs">Docs</a></li>
          </ul>
          <div className="flex items-center gap-2">
            <a href="/app" className="btn btn-line hidden min-h-10 px-4 sm:inline-flex">
              {signedIn ? "Dashboard" : "Sign in"}
            </a>
            <button type="button" onClick={goToCall} className="btn btn-primary min-h-10 px-4">
              Try the call
            </button>
            <div className="hidden sm:block">
              <ThemeToggle />
            </div>
          </div>
        </nav>
      </header>

      <main id="main" tabIndex={-1} className="outline-none">
        {/* Hero */}
        <section aria-labelledby="hero-title" className="relative overflow-hidden">
          <Halftone className="absolute left-0 top-0 hidden h-full w-[28%] opacity-90 md:block" anchors={heroLeft} />
          <Halftone className="absolute right-0 top-0 hidden h-full w-[28%] opacity-90 md:block" anchors={heroRight} />
          <div className="relative mx-auto max-w-6xl px-4 pb-16 pt-12 text-center sm:px-6 md:pt-20">
            <motion.p
              initial={reduce ? false : { opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.6, ease }}
              className="mx-auto inline-flex items-center gap-2 border border-brand-line bg-accent-soft px-3 py-1 font-mono text-[0.6875rem] uppercase tracking-[0.1em] text-accent-text"
            >
              <span aria-hidden="true" className="size-1.5 rounded-full bg-accent motion-safe:animate-pulse" />
              For everyone living away from home
            </motion.p>
            <h1 id="hero-title" className="mt-6 text-display font-extralight leading-[0.9] tracking-[-0.055em]">
              {words.map((w, i) => (
                <span key={w} className={`inline-block overflow-hidden pb-[0.08em] align-bottom ${i === 0 ? "mr-[0.22em]" : ""}`}>
                  <motion.span
                    className={`inline-block ${i === 1 ? "text-accent-display" : ""}`}
                    initial={reduce ? false : { y: "105%" }}
                    animate={{ y: "0%" }}
                    transition={{ duration: 1, delay: 0.1 + i * 0.12, ease }}
                  >
                    {w}
                  </motion.span>
                </span>
              ))}
            </h1>
            <motion.p
              initial={reduce ? false : { opacity: 0, y: 14 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.8, delay: 0.35, ease }}
              className="mx-auto mt-6 max-w-[34ch] text-lead leading-snug text-fg-muted sm:max-w-[44ch]"
            >
              Everyone builds AI that calls your mother. This one is your mother calling you.
            </motion.p>
            <motion.div
              initial={reduce ? false : { opacity: 0, y: 14 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.8, delay: 0.45, ease }}
              className="mt-8 flex flex-wrap justify-center gap-3"
            >
              <button type="button" onClick={goToCall} className="btn btn-primary min-h-12 px-6">
                Answer the demo call
              </button>
              <a href="/app" className="btn btn-line min-h-12 px-6">
                {signedIn ? "Open your dashboard" : "Set up your Mummy"}
              </a>
            </motion.div>
            <motion.p
              initial={reduce ? false : { y: 8 }}
              animate={{ y: 0 }}
              transition={{ duration: 0.8, delay: 0.5, ease }}
              className="mt-8 text-small text-fg-muted"
            >
              Runs on Sarvam AI: Saaras · Sarvam 105B · Prism · Bulbul · voice cloning
            </motion.p>
            <div ref={windowRef} className="mt-12 text-left">
              <HeroWindow answerRef={answerRef} />
            </div>
            <p className="mx-auto mt-5 max-w-[48ch] text-small text-fg-muted">
              The demo uses a stock AI voice, lasts {limits.call.demoMaxSeconds} seconds and needs your microphone. Nothing is recorded.
            </p>
          </div>
        </section>

        <PixelSections onCall={goToCall} signedIn={signedIn === true} />
      </main>

      <PixelFooter />
    </div>
  );
}
