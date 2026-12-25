import { AnimatePresence, motion, useReducedMotion, useScroll, useSpring, useTransform } from "motion/react";
import { useRef, useState, type PointerEvent as ReactPointerEvent, type ReactNode } from "react";
import { teleManas } from "../../config/helplines";
import { languages } from "../../config/languages";
import { limits } from "../../config/limits";
import { BrandMark } from "../components/BrandMark";
import { Chip } from "../components/Chip";
import { ThemeToggle } from "../components/ThemeToggle";
import { Halftone } from "./Halftone";
import { HeroWindow } from "./HeroWindow";
import { ConsentCodeCard, DodgeRuleCard, HardLimitCard } from "./RuleCards";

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
const ctaDots: [number, number, number][] = [
  [0.92, 0.2, 0.45],
  [0.05, 0.95, 0.35],
];

function Reveal({ children, delay = 0, className = "" }: { children: ReactNode; delay?: number; className?: string }) {
  const reduce = useReducedMotion() ?? false;
  return (
    <motion.div
      initial={reduce ? false : { opacity: 0, y: 28 }}
      whileInView={{ opacity: 1, y: 0 }}
      viewport={{ once: true, margin: "-80px" }}
      transition={{ duration: 0.8, delay, ease }}
      className={className}
    >
      {children}
    </motion.div>
  );
}

function SectionHead({ id, label, title, intro, light = false }: { id: string; label: string; title: ReactNode; intro?: ReactNode; light?: boolean }) {
  return (
    <Reveal>
      <p className={`font-mono text-label uppercase tracking-[0.1em] ${light ? "text-ink/80" : "text-accent-text"}`}>{label}</p>
      <h2 id={id} className="mt-3 text-h2 font-light leading-[1.02] tracking-[-0.035em] [text-wrap:balance]">
        {title}
      </h2>
      {intro && <p className={`mt-4 max-w-[46ch] ${light ? "text-ink/85" : "text-fg-muted"}`}>{intro}</p>}
    </Reveal>
  );
}

/** A button that leans toward the pointer. */
function Magnetic({ children, onClick, className }: { children: ReactNode; onClick: () => void; className: string }) {
  const reduce = useReducedMotion() ?? false;
  const x = useSpring(0, { stiffness: 220, damping: 15 });
  const y = useSpring(0, { stiffness: 220, damping: 15 });
  const move = (e: ReactPointerEvent<HTMLButtonElement>) => {
    if (reduce) return;
    const r = e.currentTarget.getBoundingClientRect();
    x.set((e.clientX - r.left - r.width / 2) * 0.25);
    y.set((e.clientY - r.top - r.height / 2) * 0.35);
  };
  return (
    <motion.button
      type="button"
      style={{ x, y }}
      onPointerMove={move}
      onPointerLeave={() => {
        x.set(0);
        y.set(0);
      }}
      onClick={onClick}
      className={className}
    >
      {children}
    </motion.button>
  );
}

const steps: { n: number; title: string; body: string; art: ReactNode }[] = [
  {
    n: 1,
    title: "She says yes, out loud",
    body: "You send her a private link on WhatsApp. She reads one consent line with a fresh code and talks for about 15 seconds. That becomes her voice.",
    art: (
      <div className="flex h-10 items-end gap-1" aria-hidden="true">
        {[8, 18, 30, 22, 36, 14, 26, 40, 20, 12, 28, 18, 34, 10].map((h, i) => (
          <motion.span
            key={i}
            className="w-1.5 bg-accent"
            initial={{ height: 4 }}
            whileInView={{ height: h }}
            transition={{ duration: 0.6, delay: i * 0.04, repeat: Infinity, repeatType: "reverse", repeatDelay: 0.2 }}
          />
        ))}
      </div>
    ),
  },
  {
    n: 2,
    title: "She tells it about you",
    body: "“He never drinks water, call him Chintu.” She just talks. It becomes notes she checks before they're ever used.",
    art: (
      <dl className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-1 text-small" aria-label="Example notes">
        <dt className="label self-center">Nickname</dt>
        <dd>Chintu</dd>
        <dt className="label self-center">Habit</dt>
        <dd>Never drinks water</dd>
        <dt className="label self-center">Scolding</dt>
        <dd>“Phone neeche rakh!”</dd>
      </dl>
    ),
  },
  {
    n: 3,
    title: "Your phone rings",
    body: "At the times you pick, a notification says Mummy (AI) is calling. Answer in the browser. She speaks the moment you pick up.",
    art: (
      <motion.div
        className="flex items-center gap-3 border border-line bg-bg p-3 shadow-[0_10px_30px_-20px_rgba(10,15,44,0.6)]"
        initial={{ x: 40, opacity: 0 }}
        whileInView={{ x: 0, opacity: 1 }}
        viewport={{ once: true }}
        transition={{ duration: 0.7, ease }}
      >
        <BrandMark size={28} />
        <div>
          <p className="text-[0.9375rem] font-medium">Mummy (AI) is calling</p>
          <p className="text-small text-fg-muted">Lunch time. Khaana khaya?</p>
        </div>
      </motion.div>
    ),
  },
  {
    n: 4,
    title: "The thali keeps score",
    body: "Every answer gets a Bahana score. A high one means “photo bhej”, and the camera checks your plate. Three dodges and the real Mummy hears.",
    art: (
      <div className="flex flex-wrap items-center gap-2" aria-hidden="true">
        <Chip tone="hara" dot>
          Ate
        </Chip>
        <Chip tone="mirchi" dot>
          Dodged ×3
        </Chip>
        <Chip tone="neutral">Photo checked</Chip>
      </div>
    ),
  },
];

const protections: { title: string; detail: string }[] = [
  { title: "Spoken consent, with a code", detail: "Her voice is made only from a recording she makes live, starting with a consent line and a one-time code that is checked before anything is saved." },
  { title: "No uploads", detail: "The setup page records from the microphone and refuses files, so nobody can clone her voice from a WhatsApp voice note." },
  { title: "Delete forever, from her own link", detail: "She can hear her AI voice, pause it, or delete it. Deleting removes it from Sarvam and from our database." },
  { title: "Encrypted, and no call audio", detail: "Voice samples, notes and transcripts are encrypted with AES-256-GCM. Call audio and plate photos are never stored. Transcripts go after 30 days." },
  { title: "Honest from the first second", detail: "Every call opens with one line, added by code, saying it's AI. After that she's just Mummy." },
];

const faqs: { q: string; a: ReactNode }[] = [
  { q: "Is it really my mother's voice?", a: "Only if she sets it up herself and says yes out loud. Otherwise it's the stock AI Mummy voice, which the demo on this page uses." },
  { q: "Can it ring my actual phone number?", a: "No. A website can't ring like a real call. You get a notification that says Mummy (AI) is calling and answer in the browser. On iPhone, add the site to your Home Screen first." },
  { q: "Are my calls recorded?", a: `Call audio is never stored. Transcripts of your own calls are encrypted, only you can see them, and they're deleted after ${limits.retention.transcriptDays} days. The demo keeps nothing.` },
  { q: "Will my mother see what I said?", a: `No. After ${limits.dodges.perDayBeforeAlert} dodges in a day she gets one line, and you get a button to call her. You both agree to this first.` },
  { q: "Who is it for?", a: "Adults 18 and over who live away from home. It reminds you to eat, drink water, sleep and take your medicine. It never gives medical advice." },
  {
    q: "What if I'm not okay?",
    a: (
      <>
        If you sound unwell or mention hurting yourself, the jokes and the meter stop, and it shows {teleManas.name}:{" "}
        <a className="underline underline-offset-4" href="tel:14416">
          {teleManas.shortNumber}
        </a>{" "}
        or{" "}
        <a className="underline underline-offset-4" href="tel:18008914416">
          {teleManas.tollFree}
        </a>
        , free support from the Government of India.
      </>
    ),
  },
  { q: "Does it cost anything?", a: `No. Calls stop at ${limits.call.maxSeconds / 60} minutes and ${limits.perUser.maxCallsPerDayDefault} a day to keep it free.` },
];

function Faq() {
  const [open, setOpen] = useState<number | null>(0);
  return (
    <div className="border-t border-line">
      {faqs.map((f, i) => {
        const isOpen = open === i;
        return (
          <div key={f.q} className="border-b border-line">
            <h3>
              <button
                type="button"
                aria-expanded={isOpen}
                aria-controls={`faq-${i}`}
                onClick={() => setOpen(isOpen ? null : i)}
                className="flex w-full items-center justify-between gap-4 py-5 text-left text-lead hover:text-accent-text"
              >
                {f.q}
                <motion.span aria-hidden="true" animate={{ rotate: isOpen ? 45 : 0 }} className="font-mono text-h3 font-light text-accent-text">
                  +
                </motion.span>
              </button>
            </h3>
            <AnimatePresence initial={false}>
              {isOpen && (
                <motion.div
                  id={`faq-${i}`}
                  initial={{ height: 0, opacity: 0 }}
                  animate={{ height: "auto", opacity: 1 }}
                  exit={{ height: 0, opacity: 0 }}
                  transition={{ duration: 0.35, ease }}
                  className="overflow-hidden"
                >
                  <div className="max-w-[62ch] pb-6 text-fg-muted">{f.a}</div>
                </motion.div>
              )}
            </AnimatePresence>
          </div>
        );
      })}
    </div>
  );
}

function Steps() {
  const ref = useRef<HTMLDivElement>(null);
  const reduce = useReducedMotion() ?? false;
  const { scrollYProgress } = useScroll({ target: ref, offset: ["start 75%", "end 55%"] });
  const scaleY = useTransform(scrollYProgress, [0, 1], [0, 1]);
  return (
    <div ref={ref} className="relative md:pl-10">
      <div aria-hidden="true" className="absolute bottom-0 left-3 top-0 hidden w-px bg-line md:block">
        <motion.div style={{ scaleY }} className="h-full w-px origin-top bg-accent" />
      </div>
      <ol className="grid gap-5">
        {steps.map((s, i) => (
          <motion.li
            key={s.n}
            initial={reduce ? false : { opacity: 0, y: 28 }}
            whileInView={{ opacity: 1, y: 0 }}
            viewport={{ once: true, margin: "-80px" }}
            transition={{ duration: 0.8, delay: i * 0.05, ease }}
            className="relative grid gap-4 border border-line bg-bg p-5 transition-colors hover:border-accent sm:grid-cols-[minmax(0,1fr)_minmax(0,0.8fr)] sm:items-center sm:p-6"
          >
            <span aria-hidden="true" className="absolute -left-[2.15rem] top-6 hidden size-3 border-2 border-accent bg-bg md:block" />
            <div>
              <p className="font-mono text-label uppercase tracking-[0.1em] text-accent-text">Step {s.n}</p>
              <h3 className="mt-2 text-h3 font-normal leading-tight tracking-[-0.015em]">{s.title}</h3>
              <p className="mt-2 text-fg-muted">{s.body}</p>
            </div>
            <div className="flex min-h-16 items-center sm:justify-end">{s.art}</div>
          </motion.li>
        ))}
      </ol>
    </div>
  );
}

function LanguageMarquee() {
  const names = languages.map((l) => l.nativeName);
  const row = [...names, ...names];
  return (
    <div className="relative overflow-hidden border-y border-line py-6 [mask-image:linear-gradient(90deg,transparent,black_10%,black_90%,transparent)]" aria-hidden="true">
      <div className="flex w-max gap-10 text-display font-extralight leading-none tracking-[-0.03em] text-accent-display motion-safe:animate-[marquee_40s_linear_infinite]">
        {row.map((n, i) => (
          <span key={`${n}-${i}`}>{n}</span>
        ))}
      </div>
    </div>
  );
}

export function LandingPage() {
  const answerRef = useRef<HTMLButtonElement>(null);
  const windowRef = useRef<HTMLDivElement>(null);
  const reduce = useReducedMotion() ?? false;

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
            <li><a className="hover:text-fg" href="#faq">FAQ</a></li>
            <li><a className="hover:text-fg" href="/docs">Docs</a></li>
          </ul>
          <div className="flex items-center gap-2">
            <a href="/app" className="btn btn-line hidden min-h-10 px-4 sm:inline-flex">
              Sign in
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
                Set up your Mummy
              </a>
            </motion.div>
            <motion.p
              initial={reduce ? false : { opacity: 0 }}
              animate={{ opacity: 1 }}
              transition={{ duration: 1, delay: 0.7 }}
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

        {/* Orange band: the rules, as working demos */}
        <section id="rules" aria-labelledby="rules-title" className="bg-brand text-ink">
          <div className="mx-auto max-w-6xl px-4 py-16 sm:px-6 md:py-24">
            <SectionHead
              id="rules-title"
              light
              label="The rules"
              title={
                <>
                  Every excuse has a price.
                  <br />
                  Some lines are never crossed.
                </>
              }
              intro="Three small things that make this a mother, not a chatbot. Play with them."
            />
            <div className="mt-10 grid gap-4 md:grid-cols-3">
              <DodgeRuleCard />
              <ConsentCodeCard />
              <HardLimitCard />
            </div>
          </div>
        </section>

        {/* How it works */}
        <section id="how" aria-labelledby="how-title" className="border-b border-line">
          <div className="mx-auto grid max-w-6xl gap-10 px-4 py-16 sm:px-6 md:grid-cols-[minmax(0,4fr)_minmax(0,7fr)] md:py-24">
            <div className="md:sticky md:top-24 md:self-start">
              <SectionHead
                id="how-title"
                label="How it works"
                title={
                  <>
                    Mummy sets it up.
                    <br />
                    You pick up.
                  </>
                }
              />
            </div>
            <Steps />
          </div>
        </section>

        {/* Her voice */}
        <section id="voice" aria-labelledby="voice-title" className="border-b border-line bg-surface">
          <div className="mx-auto grid max-w-6xl gap-10 px-4 py-16 sm:px-6 md:grid-cols-[minmax(0,4fr)_minmax(0,7fr)] md:py-24">
            <SectionHead
              id="voice-title"
              label="Her voice, her rules"
              title={
                <>
                  Her voice.
                  <br />
                  Her say.
                </>
              }
              intro="A cloned voice of your mother is a serious thing. These rules are built into the code."
            />
            <ul className="border-t border-line">
              {protections.map((p, i) => (
                <motion.li
                  key={p.title}
                  initial={reduce ? false : { opacity: 0, y: 20 }}
                  whileInView={{ opacity: 1, y: 0 }}
                  viewport={{ once: true, margin: "-60px" }}
                  transition={{ duration: 0.7, delay: i * 0.06, ease }}
                  className="grid gap-1 border-b border-line py-5 sm:grid-cols-[minmax(0,2fr)_minmax(0,3fr)] sm:gap-8"
                >
                  <h3 className="text-lead font-normal leading-snug">{p.title}</h3>
                  <p className="text-fg-muted">{p.detail}</p>
                </motion.li>
              ))}
            </ul>
          </div>
        </section>

        {/* Languages */}
        <section id="languages" aria-labelledby="lang-title">
          <div className="mx-auto max-w-6xl px-4 pt-16 sm:px-6 md:pt-24">
            <SectionHead
              id="lang-title"
              label="Languages"
              title={
                <>
                  Her language.
                  <br />
                  Her nicknames.
                </>
              }
              intro="A language turns on only after a full test call in it passes. She mixes in English words, like she does anyway."
            />
          </div>
          <div className="mt-10">
            <LanguageMarquee />
          </div>
          <div className="mx-auto max-w-6xl px-4 pb-16 pt-8 sm:px-6 md:pb-24">
            <ul className="grid grid-cols-2 gap-px border border-line bg-line sm:grid-cols-4 lg:grid-cols-6">
              {languages.map((l) => (
                <li key={l.id} className="flex flex-col justify-between gap-3 bg-bg p-4" lang={l.sttCode}>
                  <span className="text-h3 font-light leading-tight">{l.nativeName}</span>
                  <span className="flex flex-col items-start gap-1.5 text-small text-fg-muted" lang="en">
                    {l.name}
                    {l.enabled ? <Chip tone="ink">Live</Chip> : <Chip>Not yet</Chip>}
                  </span>
                </li>
              ))}
            </ul>
          </div>
        </section>

        {/* FAQ */}
        <section id="faq" aria-labelledby="faq-title" className="border-t border-line">
          <div className="mx-auto grid max-w-6xl gap-10 px-4 py-16 sm:px-6 md:grid-cols-[minmax(0,4fr)_minmax(0,7fr)] md:py-24">
            <SectionHead
              id="faq-title"
              label="Questions"
              title={
                <>
                  Before you
                  <br />
                  pick up.
                </>
              }
            />
            <Faq />
          </div>
        </section>

        {/* CTA */}
        <section aria-labelledby="cta" className="relative overflow-hidden bg-brand text-ink">
          <Halftone className="absolute inset-0 h-full w-full opacity-30" anchors={ctaDots} color="#17120e" spacing={12} />
          <div className="relative mx-auto flex max-w-6xl flex-col items-start gap-8 px-4 py-20 sm:px-6 md:flex-row md:items-end md:justify-between md:py-28">
            <div>
              <p className="font-mono text-label uppercase tracking-[0.1em] text-ink/80">She's waiting</p>
              <h2 id="cta" className="mt-3 text-h2 font-extralight leading-[1.02] tracking-[-0.04em]">
                Pick up.
                <br />
                She's calling.
              </h2>
            </div>
            <Magnetic onClick={goToCall} className="btn min-h-14 bg-ink px-7 text-lead text-white hover:bg-[#2e241d]">
              Answer the demo call
            </Magnetic>
          </div>
        </section>
      </main>

      <footer className="bg-bg">
        <div className="mx-auto flex max-w-6xl flex-col gap-4 px-4 py-10 text-small text-fg-muted sm:px-6 md:flex-row md:items-center md:justify-between">
          <p className="flex items-center gap-2">
            <BrandMark size={22} />
            Built for the Sarvam AI Year-End Hackathon. Speech, voices and replies by Sarvam AI.
          </p>
          <p className="flex flex-wrap gap-4">
            <a className="hover:text-fg" href="/docs">
              Help and docs
            </a>
            <a className="hover:text-fg" href="https://github.com/rajayadavikrahi/khaana-khaya" rel="noopener noreferrer" target="_blank">
              Source code
            </a>
            <span>
              Not okay? {teleManas.name}:{" "}
              <a className="text-fg underline underline-offset-4" href="tel:14416">
                {teleManas.shortNumber}
              </a>
            </span>
          </p>
        </div>
      </footer>
    </div>
  );
}
