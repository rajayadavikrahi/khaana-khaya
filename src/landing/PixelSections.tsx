import { AnimatePresence, motion, useReducedMotion, useSpring } from "motion/react";
import { useEffect, useState, type PointerEvent as ReactPointerEvent, type ReactNode } from "react";
import { teleManas } from "../../config/helplines";
import { languages } from "../../config/languages";
import { limits } from "../../config/limits";
import { Compare, pricesSchema, Toggle, type Prices } from "../app/PlanPage";
import { BrandMark } from "../components/BrandMark";
import { api } from "../lib/api";
import { PixelCanvas } from "./pixel/PixelCanvas";
import { bandScene, bands, fieldScene, koiScene, nightScene, riceScene, sunsetOrange, sunsetScene, sunsetSteel } from "./pixel/scenes";
import { ConsentCodeCard, DodgeRuleCard, HardLimitCard } from "./RuleCards";

/**
 * Everything below the hero, in a dithered pixel-art style: small scenes drawn
 * on a coarse grid with a few colours each, and real physics underneath
 * (ripples, steering fish, grass springs, falling rice).
 */
const ease = [0.16, 1, 0.3, 1] as const;
const card = "overflow-hidden rounded-[1.75rem]";

function Reveal({ children, delay = 0, className = "" }: { children: ReactNode; delay?: number; className?: string }) {
  const reduce = useReducedMotion() ?? false;
  return (
    <motion.div initial={reduce ? false : { opacity: 0, y: 24 }} whileInView={{ opacity: 1, y: 0 }} viewport={{ once: true, margin: "-60px" }} transition={{ duration: 0.7, delay, ease }} className={className}>
      {children}
    </motion.div>
  );
}

function Head({ id, kicker, title, intro }: { id: string; kicker: string; title: ReactNode; intro?: ReactNode }) {
  return (
    <Reveal>
      <p className="text-small font-medium text-accent-text">{kicker}</p>
      <h2 id={id} className="mt-2 text-h2 font-light leading-[1.02] tracking-[-0.035em] [text-wrap:balance]">
        {title}
      </h2>
      {intro && <p className="mt-3 max-w-[48ch] text-fg-muted">{intro}</p>}
    </Reveal>
  );
}

function Caption({ children }: { children: ReactNode }) {
  return <p className="pointer-events-none absolute bottom-3 left-3 rounded-full bg-ink/85 px-3 py-1.5 text-small text-white">{children}</p>;
}

/** One scene object per mount; scenes keep their own physics state. */
function useScene<T>(make: () => T): T {
  const [s] = useState(make);
  return s;
}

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

/* ---------------- The rules ---------------- */

function Rules() {
  const field = useScene(() => fieldScene());
  const koi = useScene(() => koiScene());
  const dodge = useScene(() => bandScene(bands.mirchi, 2));
  const consent = useScene(() => bandScene(bands.haldi, 5));
  const steel = useScene(() => sunsetScene(sunsetSteel));
  const rules: { scene: typeof dodge; label: string; body: ReactNode }[] = [
    { scene: dodge, label: "", body: <DodgeRuleCard /> },
    { scene: consent, label: "", body: <ConsentCodeCard /> },
    { scene: steel, label: "", body: <HardLimitCard /> },
  ];
  return (
    <section id="rules" aria-labelledby="rules-title" className="bg-surface">
      <div className="mx-auto max-w-6xl px-4 py-16 sm:px-6 md:py-24">
        <Head
          id="rules-title"
          kicker="The rules"
          title={
            <>
              Every excuse has a price.
              <br />
              Some lines are never crossed.
            </>
          }
          intro="Three small things that make this a mother, not a chatbot. Everything on this page moves when you touch it."
        />
        <div className="mt-10 grid gap-3 md:grid-cols-3">
          <Reveal className="md:col-span-2">
            <PixelCanvas scene={field} label="A pixel-art field with a tree, drifting clouds and grass that bends as you move past it" className={`${card} h-64 sm:h-80`}>
              <Caption>Run your finger through the grass</Caption>
            </PixelCanvas>
          </Reveal>
          <Reveal delay={0.05}>
            <PixelCanvas scene={koi} label="A pixel-art koi pond. The fish follow your pointer; tap to feed them" className={`${card} h-64 sm:h-80`}>
              <Caption>Tap to feed the koi</Caption>
            </PixelCanvas>
          </Reveal>
          {rules.map((r, i) => (
            <Reveal key={i} delay={0.05 * i} className={`${card} flex flex-col bg-white`}>
              <PixelCanvas scene={r.scene} label={r.label} className="h-28 shrink-0" />
              <div className="flex flex-1 flex-col [&>*]:flex-1">{r.body}</div>
            </Reveal>
          ))}
        </div>
      </div>
    </section>
  );
}

/* ---------------- How it works ---------------- */

const steps: { title: string; body: string; band: keyof typeof bands }[] = [
  { title: "She says yes, out loud", body: "You send her a private link on WhatsApp. She reads one consent line with a fresh code and talks for about 15 seconds. That becomes her voice.", band: "purple" },
  { title: "She tells it about you", body: "“He never drinks water, call him Chintu.” She just talks. It becomes notes she checks before they're ever used.", band: "teal" },
  { title: "Your phone rings", body: "At the times you pick, a notification says Mummy (AI) is calling. Answer in the browser. She speaks the moment you pick up.", band: "orange" },
  { title: "The thali keeps score", body: "Every answer gets a Bahana score. A high one means “photo bhej”. Three dodges in a day and the real Mummy hears.", band: "green" },
];

function StepCard({ n, s }: { n: number; s: (typeof steps)[number] }) {
  const scene = useScene(() => bandScene(bands[s.band], n * 3));
  return (
    <li className={`${card} flex flex-col border border-line bg-bg`}>
      <PixelCanvas scene={scene} label="" className="h-24 shrink-0">
        <span aria-hidden="true" className="absolute left-4 top-4 grid size-10 place-items-center rounded-full bg-white font-mono text-lead text-ink">
          {n}
        </span>
      </PixelCanvas>
      <div className="p-5">
        <h3 className="text-lead leading-snug">
          <span className="sr-only">Step {n}: </span>
          {s.title}
        </h3>
        <p className="mt-2 text-fg-muted">{s.body}</p>
      </div>
    </li>
  );
}

function How() {
  return (
    <section id="how" aria-labelledby="how-title">
      <div className="mx-auto max-w-6xl px-4 py-16 sm:px-6 md:py-24">
        <Head
          id="how-title"
          kicker="How it works"
          title={
            <>
              Mummy sets it up.
              <br />
              You pick up.
            </>
          }
        />
        <ol className="mt-10 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          {steps.map((s, i) => (
            <StepCard key={s.title} n={i + 1} s={s} />
          ))}
        </ol>
      </div>
    </section>
  );
}

/* ---------------- Her voice ---------------- */

const protections: { title: string; detail: string }[] = [
  { title: "Spoken consent, with a code", detail: "Her voice is made only from a recording she makes live, starting with a consent line and a one-time code that is checked before anything is saved." },
  { title: "No uploads", detail: "The setup page records from the microphone and refuses files, so nobody can clone her voice from a WhatsApp voice note." },
  { title: "Delete forever, from her own link", detail: "She can hear her AI voice, pause it, or delete it. Deleting removes it from Sarvam and from our database." },
  { title: "Encrypted, and no call audio", detail: "Voice samples, notes and transcripts are encrypted with AES-256-GCM. Call audio and plate photos are never stored. Transcripts go after 30 days." },
  { title: "Honest from the first second", detail: "Every call opens with one line, added by code, saying it's AI. After that she's just Mummy." },
];

function Voice() {
  const reduce = useReducedMotion() ?? false;
  const night = useScene(() => nightScene());
  return (
    <section id="voice" aria-labelledby="voice-title" className="bg-surface">
      <div className="mx-auto grid max-w-6xl gap-3 px-4 py-16 sm:px-6 md:grid-cols-[minmax(0,5fr)_minmax(0,7fr)] md:py-24">
        <PixelCanvas scene={night} label="A pixel-art city at night with a crescent moon, lit windows and a passing train. Tap the sky for a shooting star" className={`${card} min-h-80`}>
          <div className="absolute inset-x-3 top-3 rounded-2xl bg-ink/85 p-5 text-white">
            <p className="text-small font-medium text-[#ffb37a]">Her voice, her rules</p>
            <h2 id="voice-title" className="mt-1 text-h3 font-light leading-tight">
              A cloned voice of your mother is a serious thing.
            </h2>
          </div>
          <Caption>Tap the sky</Caption>
        </PixelCanvas>
        <ul className={`${card} border border-line bg-bg px-5 sm:px-7`}>
          {protections.map((p, i) => (
            <motion.li
              key={p.title}
              initial={reduce ? false : { opacity: 0, y: 16 }}
              whileInView={{ opacity: 1, y: 0 }}
              viewport={{ once: true, margin: "-60px" }}
              transition={{ duration: 0.6, delay: i * 0.04, ease }}
              className="border-b border-line py-5 last:border-b-0"
            >
              <h3 className="text-lead leading-snug">{p.title}</h3>
              <p className="mt-1 text-fg-muted">{p.detail}</p>
            </motion.li>
          ))}
        </ul>
      </div>
    </section>
  );
}

/* ---------------- Languages ---------------- */

function Languages() {
  const names = languages.map((l) => l.nativeName);
  const row = [...names, ...names];
  return (
    <section id="languages" aria-labelledby="lang-title">
      <div className="mx-auto max-w-6xl px-4 pt-16 sm:px-6 md:pt-24">
        <Head
          id="lang-title"
          kicker="Languages"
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
      <div className="relative mt-10 overflow-hidden py-4 [mask-image:linear-gradient(90deg,transparent,black_10%,black_90%,transparent)]" aria-hidden="true">
        <div className="flex w-max gap-10 text-display font-extralight leading-none tracking-[-0.03em] text-accent-display motion-safe:animate-[marquee_40s_linear_infinite]">
          {row.map((n, i) => (
            <span key={`${n}-${i}`}>{n}</span>
          ))}
        </div>
      </div>
      <div className="mx-auto max-w-6xl px-4 pb-16 pt-8 sm:px-6 md:pb-24">
        <ul className="grid grid-cols-2 gap-3 sm:grid-cols-4 lg:grid-cols-6">
          {languages.map((l) => (
            <li key={l.id} className={`flex flex-col justify-between gap-3 rounded-2xl border p-4 ${l.enabled ? "border-accent bg-accent-soft" : "border-line bg-bg"}`} lang={l.sttCode}>
              <span className="text-h3 font-light leading-tight">{l.nativeName}</span>
              <span className="flex items-center justify-between gap-2 text-small text-fg-muted" lang="en">
                {l.name}
                <span className={l.enabled ? "font-medium text-accent-text" : ""}>{l.enabled ? "Live" : "Soon"}</span>
              </span>
            </li>
          ))}
        </ul>
      </div>
    </section>
  );
}

/* ---------------- Rice ---------------- */

function Rice() {
  const [count, setCount] = useState(0);
  const rice = useScene(() => riceScene({ onCount: setCount }));
  return (
    <section aria-labelledby="rice-title" className="bg-surface">
      <div className="mx-auto max-w-6xl px-4 py-16 sm:px-6 md:py-24">
        <div className="grid gap-3 md:grid-cols-[minmax(0,4fr)_minmax(0,8fr)]">
          <div className={`${card} flex flex-col justify-between gap-6 border border-line bg-bg p-6`}>
            <div>
              <p className="text-small font-medium text-accent-text">A small break</p>
              <h2 id="rice-title" className="mt-2 text-h2 font-light leading-[1.02] tracking-[-0.035em]">
                Fill the katori.
              </h2>
              <p className="mt-3 text-fg-muted">Press and drag on the dark side to pour rice. Every grain falls, slides off the slopes and piles up, like the real thing. Mummy would approve.</p>
            </div>
            <div>
              <p className="text-h3 font-light tabular-nums" aria-live="polite">
                {count.toLocaleString()} <span className="text-lead text-fg-muted">grains</span>
              </p>
              <div className="mt-4 flex flex-wrap gap-2">
                <button type="button" className="btn btn-primary" onClick={() => rice.handful()}>
                  Pour a handful
                </button>
                <button type="button" className="btn btn-line" onClick={() => rice.reset()}>
                  Empty it
                </button>
              </div>
            </div>
          </div>
          <PixelCanvas scene={rice} pour px={4} label={`A steel katori on a dark table with ${count} grains of rice. Press and drag to pour more`} className={`${card} h-80 cursor-crosshair bg-[#120d0a] sm:h-[26rem]`} />
        </div>
      </div>
    </section>
  );
}

/* ---------------- Plans ---------------- */

function Pricing({ signedIn }: { signedIn: boolean }) {
  const [p, setP] = useState<Prices | null>(null);
  const [region, setRegion] = useState<"in" | "intl">("in");
  const [interval, setInterval_] = useState<"month" | "year">("year");
  const free = useScene(() => bandScene(bands.green, 4));
  const plus = useScene(() => bandScene(bands.orange, 9));
  useEffect(() => {
    void api("/api/billing/prices", pricesSchema).then((r) => {
      if (r.ok) {
        setP(r.data);
        setRegion(r.data.region);
      }
    });
  }, []);
  const price = p?.prices.find((x) => x.region === region && x.interval === interval);
  const saving = p?.prices.find((x) => x.region === region && x.interval === "year")?.saving ?? 0;
  return (
    <section id="plans" aria-labelledby="plans-title" className="bg-surface">
      <div className="mx-auto max-w-6xl px-4 py-16 sm:px-6 md:py-24">
        <Head id="plans-title" kicker="Plans" title={<>Free to start.<br />Plus when she calls a lot.</>} intro="Prices include taxes. Cancel any time." />
        {p ? (
          <>
            <div className="mt-8 flex flex-wrap gap-2">
              <Toggle label="Where you pay from" value={region} onChange={setRegion} options={[["in", "India ₹"], ["intl", "Other countries $"]]} />
              <Toggle label="Billing" value={interval} onChange={setInterval_} options={[["month", "Monthly"], ["year", saving ? `Yearly · save ${saving}%` : "Yearly"]]} />
            </div>
            <div className="mt-6 grid gap-3 md:grid-cols-[minmax(0,1fr)_minmax(0,1fr)_minmax(0,1.4fr)]">
              <div className={`${card} flex flex-col border border-line bg-bg`}>
                <PixelCanvas scene={free} label="" className="h-20 shrink-0" />
                <div className="flex flex-1 flex-col p-5">
                  <h3 className="text-lead">Free</h3>
                  <p className="mt-1 text-h2 font-light tracking-[-0.03em]">{region === "in" ? "₹0" : "$0"}</p>
                  <p className="mt-2 text-fg-muted">{p.plans.free.callsPerDay} calls a day, her voice, the Bahana Meter. Enough to see if it works for you.</p>
                  <a href="/app" className="btn btn-line mt-auto self-start">
                    {signedIn ? "Open dashboard" : "Start free"}
                  </a>
                </div>
              </div>
              <div className={`${card} flex flex-col border border-accent bg-bg`}>
                <PixelCanvas scene={plus} label="" className="h-20 shrink-0" />
                <div className="flex flex-1 flex-col p-5">
                  <h3 className="text-lead">Plus</h3>
                  <p className="mt-1">
                    <span className="text-h2 font-light tracking-[-0.03em]">{price?.label}</span>
                    <span className="text-fg-muted"> / {interval}</span>
                  </p>
                  {interval === "year" && <p className="text-small text-fg-muted">{price?.perMonth} a month</p>}
                  <p className="mt-2 text-fg-muted">More calls, longer calls, all six reminders and the Sunday note for Mummy.</p>
                  <a href="/app/plan" className="btn btn-primary mt-4 self-start">
                    Get Plus
                  </a>
                </div>
              </div>
              <div className={`${card} border border-line bg-bg p-5`}>
                <Compare p={p} region={region} />
              </div>
            </div>
            <p className="mt-4 text-small text-fg-muted">Secure checkout by Dodo Payments{region === "in" ? " with UPI and cards" : ""}. Plus stays on until the end of what you paid for.</p>
          </>
        ) : (
          <p className="mt-8 text-fg-muted">Loading prices…</p>
        )}
      </div>
    </section>
  );
}

/* ---------------- FAQ ---------------- */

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
    <section id="faq" aria-labelledby="faq-title">
      <div className="mx-auto grid max-w-6xl gap-10 px-4 py-16 sm:px-6 md:grid-cols-[minmax(0,4fr)_minmax(0,7fr)] md:py-24">
        <Head
          id="faq-title"
          kicker="Questions"
          title={
            <>
              Before you
              <br />
              pick up.
            </>
          }
        />
        <div className="grid gap-2">
          {faqs.map((f, i) => {
            const isOpen = open === i;
            return (
              <div key={f.q} className={`rounded-2xl border transition-colors ${isOpen ? "border-accent bg-accent-soft" : "border-line bg-bg"}`}>
                <h3>
                  <button type="button" aria-expanded={isOpen} aria-controls={`faq-${i}`} onClick={() => setOpen(isOpen ? null : i)} className="flex w-full items-center justify-between gap-4 px-5 py-4 text-left text-lead">
                    {f.q}
                    <motion.span aria-hidden="true" animate={{ rotate: isOpen ? 45 : 0 }} className="font-mono text-h3 font-light text-accent-text">
                      +
                    </motion.span>
                  </button>
                </h3>
                <AnimatePresence initial={false}>
                  {isOpen && (
                    <motion.div id={`faq-${i}`} initial={{ height: 0, opacity: 0 }} animate={{ height: "auto", opacity: 1 }} exit={{ height: 0, opacity: 0 }} transition={{ duration: 0.35, ease }} className="overflow-hidden">
                      <div className="max-w-[62ch] px-5 pb-5 text-fg-muted">{f.a}</div>
                    </motion.div>
                  )}
                </AnimatePresence>
              </div>
            );
          })}
        </div>
      </div>
    </section>
  );
}

/* ---------------- Call to action and footer ---------------- */

function Cta({ onCall }: { onCall: () => void }) {
  const sunset = useScene(() => sunsetScene(sunsetOrange));
  return (
    <section aria-labelledby="cta" className="px-3 pb-3">
      <PixelCanvas scene={sunset} px={5} label="A pixel-art sunset over the sea with a small sailboat. Move across the water to make ripples" className="mx-auto min-h-[30rem] max-w-[90rem] rounded-[2rem]">
        <div className="relative mx-auto flex min-h-[30rem] max-w-6xl items-start px-4 py-10 sm:px-6 md:py-14">
          <div className="max-w-md rounded-3xl bg-ink/85 p-6 text-white sm:p-8">
            <p className="text-small font-medium text-[#ffb37a]">She's waiting</p>
            <h2 id="cta" className="mt-2 text-h2 font-extralight leading-[1.02] tracking-[-0.04em]">
              Pick up.
              <br />
              She's calling.
            </h2>
            <Magnetic onClick={onCall} className="btn btn-primary mt-6 min-h-14 px-7 text-lead">
              Answer the demo call
            </Magnetic>
          </div>
        </div>
      </PixelCanvas>
    </section>
  );
}

function Footer() {
  return (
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
  );
}

export function PixelSections({ onCall, signedIn = false }: { onCall: () => void; signedIn?: boolean }) {
  return (
    <>
      <Rules />
      <How />
      <Voice />
      <Languages />
      <Rice />
      <Pricing signedIn={signedIn} />
      <Faq />
      <Cta onCall={onCall} />
    </>
  );
}
export { Footer as PixelFooter };
