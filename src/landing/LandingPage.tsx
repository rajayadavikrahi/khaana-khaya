import { useRef, type ReactNode } from "react";
import { teleManas } from "../../config/helplines";
import { languages } from "../../config/languages";
import { limits } from "../../config/limits";
import { BrandMark } from "../components/BrandMark";
import { Chip } from "../components/Chip";
import { ThemeToggle } from "../components/ThemeToggle";
import { BahanaTry } from "./BahanaTry";
import { Phone } from "./Phone";

function SectionHead({ id, label, title, children }: { id: string; label: string; title: ReactNode; children?: ReactNode }) {
  return (
    <div className="md:sticky md:top-8">
      <p className="label">{label}</p>
      <h2 id={id} className="mt-3 text-h2 font-light leading-[1.02] tracking-[-0.035em] [text-wrap:balance]">
        {title}
      </h2>
      {children && <div className="mt-4 max-w-[38ch] text-fg-muted">{children}</div>}
    </div>
  );
}

function Section({ id, label, title, intro, children }: { id: string; label: string; title: ReactNode; intro?: ReactNode; children: ReactNode }) {
  return (
    <section aria-labelledby={id} className="border-t border-line">
      <div className="mx-auto grid max-w-6xl gap-10 px-4 py-16 sm:px-6 md:grid-cols-[minmax(0,5fr)_minmax(0,7fr)] md:gap-12 md:py-24">
        <SectionHead id={id} label={label} title={title}>
          {intro}
        </SectionHead>
        <div>{children}</div>
      </div>
    </section>
  );
}

/** Paper chit, slightly tilted, like a note stuck on the fridge. */
function Chit({ n, title, tilt, children, artifact }: { n: number; title: string; tilt: string; children: ReactNode; artifact: ReactNode }) {
  return (
    <li className={`flex flex-col border border-line-strong bg-paper p-5 ${tilt}`}>
      <p className="label">Step {n}</p>
      <h3 className="mt-2 text-h3 font-normal leading-tight tracking-[-0.015em]">{title}</h3>
      <p className="mt-2 text-fg-muted">{children}</p>
      <div className="mt-5 border-t border-dashed border-line-strong pt-4">{artifact}</div>
    </li>
  );
}

const protections: { title: string; detail: string }[] = [
  { title: "She says yes, out loud", detail: "Her voice is made only from a recording she makes on her own phone, starting with a spoken consent line that is checked before anything is saved." },
  { title: "No uploads", detail: "The setup page records live from the microphone and refuses files, so nobody can clone her voice from a WhatsApp voice note." },
  { title: "Delete forever, from her own link", detail: "She can hear her AI voice, pause it, or delete it. Deleting removes it from Sarvam and from our database." },
  { title: "Encrypted", detail: "Voice samples, her notes and call transcripts are encrypted with AES-256-GCM. Call audio is never stored." },
  { title: "Every call says it's AI", detail: "The first line of every call is added by code and can't be skipped: she tells you she's AI Mummy." },
  { title: "Never money, OTPs or passwords", detail: "Hard rules in code stop the AI from asking for money, OTPs, passwords or bank details, from talking about weight or body, and from giving medical advice." },
];

const faqs: { q: string; a: ReactNode }[] = [
  {
    q: "Is it really my mother's voice?",
    a: "Only if she sets it up herself and says yes out loud. Otherwise you get the stock AI Mummy voice, which is what the demo on this page uses. Either way, every call starts with her saying she's an AI.",
  },
  {
    q: "Can it ring my actual phone number?",
    a: "No. A website can't ring like a real phone call. You get a notification that says Mummy (AI) is calling, and you answer in the browser. On iPhone, add the site to your Home Screen first so notifications work.",
  },
  {
    q: "Are my calls recorded?",
    a: `Call audio is never stored. Transcripts of your own calls are encrypted, shown only to you, and deleted after ${limits.retention.transcriptDays} days. The demo on this page keeps nothing.`,
  },
  {
    q: "Will my mother see what I said?",
    a: `No. If you dodge ${limits.dodges.perDayBeforeAlert} times in a day, she gets one line saying so and you get a button to call her. You both agree to this during setup. She never gets a transcript.`,
  },
  {
    q: "Who is it for?",
    a: "Adults 18 and over who live away from home. It reminds you to eat, drink water, sleep and take your medicine. It isn't a doctor: it never gives medical advice or changes a dose.",
  },
  {
    q: "What if I'm not okay?",
    a: (
      <>
        If you sound unwell, say you're skipping food on purpose, or mention hurting yourself, the jokes and the meter switch off and it shows {teleManas.name}:{" "}
        <a className="underline underline-offset-4" href="tel:14416">
          {teleManas.shortNumber}
        </a>{" "}
        or{" "}
        <a className="underline underline-offset-4" href="tel:18008914416">
          {teleManas.tollFree}
        </a>
        , free mental health support from the Government of India.
      </>
    ),
  },
  {
    q: "Does it cost anything?",
    a: `No. To keep it free, calls stop at ${limits.call.maxSeconds / 60} minutes and ${limits.perUser.maxCallsPerDayDefault} a day, and the demo allows ${limits.perIp.demoCallsPerDay} calls a day.`,
  },
];

export function LandingPage() {
  const answerRef = useRef<HTMLButtonElement>(null);
  const heroRef = useRef<HTMLElement>(null);

  const goToCall = () => {
    heroRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
    window.setTimeout(() => answerRef.current?.focus({ preventScroll: true }), 400);
  };

  return (
    <>
      <a href="#main" className="skip-link">
        Skip to content
      </a>

      {/* Hero: always ink, opens into the light page */}
      <header ref={heroRef} className="bg-ink text-[#f2f3f5]">
        <nav aria-label="Main" className="mx-auto flex max-w-6xl items-center justify-between gap-4 px-4 py-4 sm:px-6">
          <a href="/" className="flex items-center gap-2.5 text-lg font-medium tracking-[-0.01em]">
            <BrandMark size={30} />
            Khaana Khaya?
          </a>
          <ul className="hidden items-center gap-6 text-[0.9375rem] text-[#c9cdd2] md:flex">
            <li><a className="hover:text-white" href="#how">How it works</a></li>
            <li><a className="hover:text-white" href="#meter">Bahana Meter</a></li>
            <li><a className="hover:text-white" href="#voice">Her voice</a></li>
            <li><a className="hover:text-white" href="#faq">FAQ</a></li>
          </ul>
          <div className="[&_button]:border-[#3d4148] [&_button]:text-[#f2f3f5]">
            <ThemeToggle />
          </div>
        </nav>

        <div className="mx-auto max-w-6xl px-4 pb-20 pt-10 text-center sm:px-6 md:pt-16">
          <p className="font-mono text-label uppercase tracking-[0.1em] text-[#a8adb5]">For everyone living away from home</p>
          <h1 className="mt-5 text-display font-extralight leading-[0.86] tracking-[-0.055em]">
            Khaana <span className="text-haldi">khaya?</span>
          </h1>
          <p className="mx-auto mt-6 max-w-[34ch] text-lead leading-snug text-[#c9cdd2] sm:max-w-[44ch]">
            Everyone builds AI that calls your mother. This one is your mother calling you.
          </p>

          <div className="relative mt-14">
            <aside aria-label="What happens on the call" className="pointer-events-none absolute inset-0 hidden lg:block">
              <div className="absolute left-0 top-16 w-64 -rotate-2 border border-[#3d4148] bg-[#1a1c1f] p-4 text-left">
                <p className="font-mono text-label uppercase tracking-[0.08em] text-haldi">First line</p>
                <p className="mt-2 text-[0.9375rem] text-[#e6e8eb]">Every call opens with her saying she's AI Mummy. Code adds it; it can't be skipped.</p>
              </div>
              <div className="absolute right-0 top-40 w-64 rotate-[1.5deg] border border-[#3d4148] bg-[#1a1c1f] p-4 text-left">
                <p className="font-mono text-label uppercase tracking-[0.08em] text-haldi">The thali</p>
                <p className="mt-2 text-[0.9375rem] text-[#e6e8eb]">Each answer gets a Bahana score from Sarvam Prism while she's already replying.</p>
              </div>
              <div className="absolute bottom-20 left-10 w-56 rotate-1 border border-[#3d4148] bg-[#1a1c1f] p-4 text-left">
                <p className="font-mono text-label uppercase tracking-[0.08em] text-haldi">Her language</p>
                <p className="mt-2 text-[0.9375rem] text-[#e6e8eb]">Hindi with English words mixed in, the way she actually talks. Or English.</p>
              </div>
            </aside>
            <Phone answerRef={answerRef} />
          </div>
          <p className="mx-auto mt-6 max-w-[42ch] text-small text-[#a8adb5]">
            The demo uses a stock AI voice, lasts {limits.call.demoMaxSeconds} seconds and needs your microphone. Nothing is recorded.
          </p>
        </div>
      </header>

      <main id="main" tabIndex={-1} className="bg-bg text-fg outline-none">
        <Section
          id="how"
          label="How it works"
          title={
            <>
              Mummy sets it up.
              <br />
              You pick up.
            </>
          }
        >
          <ol className="grid gap-6 sm:grid-cols-2">
            <Chit
              n={1}
              title="She says yes, out loud"
              tilt="sm:-rotate-1"
              artifact={<p className="text-[0.9375rem]">“I am [her name], and I allow Khaana Khaya to use my voice for calls to [your name].”</p>}
            >
              You send her a private link on WhatsApp. She reads one consent line and talks for about 15 seconds. That recording becomes her AI voice.
            </Chit>
            <Chit
              n={2}
              title="She tells it about you"
              tilt="sm:rotate-[0.8deg] sm:translate-y-4"
              artifact={
                <dl className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-1 text-[0.9375rem]">
                  <dt className="label self-center">Nickname</dt>
                  <dd>Chintu</dd>
                  <dt className="label self-center">Habit</dt>
                  <dd>Never drinks water</dd>
                  <dt className="label self-center">Lunch</dt>
                  <dd>1:30 pm</dd>
                </dl>
              }
            >
              “He never drinks water, call him Chintu.” She just talks; it turns that into notes she checks and confirms.
            </Chit>
            <Chit
              n={3}
              title="Your phone rings"
              tilt="sm:rotate-[0.4deg]"
              artifact={
                <div className="flex items-center gap-3 border border-line bg-bg p-3">
                  <BrandMark size={28} />
                  <div className="min-w-0 flex-1">
                    <p className="text-[0.9375rem] font-medium">Mummy (AI) is calling</p>
                    <p className="text-small text-fg-muted">Answer · Later</p>
                  </div>
                </div>
              }
            >
              At the times you pick, a notification says Mummy (AI) is calling. Answer in the browser and talk. She uses her language and her nicknames.
            </Chit>
            <Chit
              n={4}
              title="Dodge three times, she finds out"
              tilt="sm:-rotate-[1.2deg] sm:translate-y-4"
              artifact={
                <p className="flex flex-wrap items-center gap-2 text-[0.9375rem]">
                  <Chip tone="mirchi" dot>Dodged ×3</Chip>
                  <span>“Chintu dodged three times today. Call him?”</span>
                </p>
              }
            >
              The real Mummy gets one line and you get a one-tap button to call her. No transcript, ever. You both agree to this at setup.
            </Chit>
          </ol>
        </Section>

        <Section
          id="meter"
          label="Bahana Meter"
          title={
            <>
              Type your best excuse.
              <br />
              The thali decides.
            </>
          }
          intro="“Haan haan, kha liya” has never fooled a mother. Now it doesn't fool the thali either."
        >
          <BahanaTry />
        </Section>

        <Section
          id="voice"
          label="Her voice, her rules"
          title={
            <>
              Her voice.
              <br />
              Her say.
            </>
          }
          intro="A cloned voice of your mother is a serious thing. These rules are built into the code, not left to the AI."
        >
          <ul className="border-t border-line">
            {protections.map((p) => (
              <li key={p.title} className="grid gap-1 border-b border-line py-5 sm:grid-cols-[minmax(0,2fr)_minmax(0,3fr)] sm:gap-8">
                <h3 className="text-lead font-normal leading-snug">{p.title}</h3>
                <p className="text-fg-muted">{p.detail}</p>
              </li>
            ))}
          </ul>
        </Section>

        <Section
          id="languages"
          label="Languages"
          title={
            <>
              Her language.
              <br />
              Her nicknames.
            </>
          }
          intro="A language goes live only after a full test call in it passes. Mummy can always mix in English words, like she does anyway."
        >
          <ul className="grid grid-cols-2 border-l border-t border-line sm:grid-cols-3">
            {languages.map((l) => (
              <li key={l.id} className="flex min-h-28 flex-col justify-between border-b border-r border-line p-4" lang={l.sttCode}>
                <span className="text-h3 font-light leading-tight">{l.nativeName}</span>
                <span className="mt-3 flex flex-col items-start gap-2 text-small text-fg-muted" lang="en">
                  {l.name}
                  {l.enabled ? <Chip tone="haldi">Live</Chip> : <Chip>Not yet</Chip>}
                </span>
              </li>
            ))}
          </ul>
        </Section>

        <Section id="faq" label="Questions" title={<>Before you<br />pick up.</>}>
          <div className="border-t border-line">
            {faqs.map((f) => (
              <details key={f.q} className="group border-b border-line">
                <summary className="flex cursor-pointer list-none items-center justify-between gap-4 py-5 text-lead [&::-webkit-details-marker]:hidden">
                  {f.q}
                  <span aria-hidden="true" className="font-mono text-fg-muted transition-transform group-open:rotate-45">+</span>
                </summary>
                <div className="max-w-[62ch] pb-6 text-fg-muted">{f.a}</div>
              </details>
            ))}
          </div>
        </Section>

        <section aria-labelledby="cta" className="bg-ink text-[#f2f3f5]">
          <div className="mx-auto flex max-w-6xl flex-col items-start gap-8 px-4 py-20 sm:px-6 md:flex-row md:items-end md:justify-between md:py-28">
            <div>
              <p className="font-mono text-label uppercase tracking-[0.1em] text-[#a8adb5]">She's waiting</p>
              <h2 id="cta" className="mt-3 text-h2 font-extralight leading-[1.02] tracking-[-0.04em]">
                Pick up.
                <br />
                She's calling.
              </h2>
            </div>
            <button type="button" onClick={goToCall} className="btn btn-haldi min-h-14 px-7 text-lead">
              Answer the demo call
            </button>
          </div>
        </section>
      </main>

      <footer className="border-t border-line bg-bg text-fg">
        <div className="mx-auto flex max-w-6xl flex-col gap-4 px-4 py-10 text-small text-fg-muted sm:px-6 md:flex-row md:items-center md:justify-between">
          <p className="flex items-center gap-2">
            <BrandMark size={22} />
            Built for the Sarvam AI Year-End Hackathon. Speech, voices and replies by Sarvam AI.
          </p>
          <p>
            Not okay? {teleManas.name}:{" "}
            <a className="text-fg underline underline-offset-4" href="tel:14416">
              {teleManas.shortNumber}
            </a>
          </p>
        </div>
      </footer>
    </>
  );
}
