import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { useParams } from "react-router";
import { z } from "zod";
import { fill, mummyCopy, type MummyLang } from "../../config/mummy-copy";
import { BrandMark } from "../components/BrandMark";
import { api, bytesToBase64 } from "../lib/api";
import { subscribeToPush } from "../lib/push";
import { useRecorder } from "./useRecorder";

const notesSchema = z.object({
  nickname: z.string().nullable(),
  foodsLoved: z.array(z.string()),
  foodsAvoided: z.array(z.string()),
  habits: z.array(z.string()),
  reminderTimes: z.array(z.string()),
  scoldings: z.array(z.string()),
  neverSay: z.array(z.string()),
});
type Notes = z.infer<typeof notesSchema>;
const prosodySchema = z.object({ seconds: z.number(), voicedSeconds: z.number(), pauses: z.number(), pauseSeconds: z.number(), loudnessSpread: z.number(), words: z.number() });
type Prosody = z.infer<typeof prosodySchema>;
const styleSchema = z.object({
  phrases: z.array(z.string()),
  interjections: z.array(z.string()),
  endearments: z.array(z.string()),
  temper: z.enum(["soft", "firm", "fiery"]),
  pace: z.number(),
  pausesPerMinute: z.number(),
  sentenceWords: z.number(),
  englishShare: z.number(),
  expressive: z.boolean(),
});
type Style = z.infer<typeof styleSchema>;

const stateSchema = z.object({
  childName: z.string(),
  language: z.string(),
  status: z.enum(["invited", "active", "paused"]),
  voiceKind: z.enum(["none", "cloned", "stock"]),
  consentGiven: z.boolean(),
  name: z.string().nullable(),
  notes: notesSchema.nullable(),
  notesConfirmed: z.boolean(),
  dodgeAlertAgreed: z.boolean(),
});
type MState = z.infer<typeof stateSchema>;
const ok = z.object({ ok: z.literal(true) }).loose();

type Step = "lang" | "intro" | "consent" | "lines" | "making" | "preview" | "notes" | "notesConfirm" | "dodge" | "manage";

const adviceKey = {
  too_quiet: "tooQuiet",
  too_loud: "tooLoud",
  too_short: "tooShort",
} as const;

function adviceText(lang: MummyLang, advice: string): string {
  const c = mummyCopy[lang];
  if (advice in adviceKey) return c[adviceKey[advice as keyof typeof adviceKey]];
  const extra: Record<string, Record<MummyLang, string>> = {
    too_noisy: { hi: "पीछे शोर बहुत है। किसी शांत कमरे में जाकर फिर कोशिश कीजिए।", en: "Too much noise behind you. Try a quieter room." },
    no_speech: { hi: "आवाज़ सुनाई नहीं दी। साफ़ बोलकर फिर कोशिश कीजिए।", en: "We couldn't hear speech. Please speak clearly and try again." },
    one_voice: { hi: "सिर्फ़ आप ही बोलिए, कोई और नहीं।", en: "Only you should speak, nobody else." },
    consent_again: { hi: "अनुमति वाली लाइन फिर से पढ़नी होगी।", en: "Please read the permission line again first." },
    new_code: { hi: "Code पुराना हो गया। नया code लेकर फिर पढ़िए।", en: "The code expired. Get a new code and read it again." },
    not_clear: { hi: c.consentNo, en: c.consentNo },
  };
  return extra[advice]?.[lang] ?? (lang === "hi" ? "कुछ गड़बड़ हुई। फिर कोशिश कीजिए।" : "Something went wrong. Please try again.");
}

function Big({ children, onClick, tone = "haldi", disabled }: { children: ReactNode; onClick: () => void; tone?: "haldi" | "line"; disabled?: boolean }) {
  return (
    <button type="button" onClick={onClick} disabled={disabled} className={`btn ${tone === "haldi" ? "btn-haldi" : "btn-line"} min-h-16 w-full text-xl disabled:opacity-50`}>
      {children}
    </button>
  );
}

function Listen({ lang, prompt }: { lang: MummyLang; prompt: string }) {
  const audio = useRef<HTMLAudioElement | null>(null);
  return (
    <button
      type="button"
      className="inline-flex min-h-12 items-center gap-2 border border-line-strong px-4 text-lg"
      onClick={() => {
        audio.current?.pause();
        audio.current = new Audio(`/voice/${lang}/${prompt}.mp3`);
        void audio.current.play().catch(() => undefined);
      }}
    >
      <svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true">
        <path fill="currentColor" d="M4 9v6h4l5 4V5L8 9H4Zm12.5 3A4.5 4.5 0 0 0 14 8v8a4.5 4.5 0 0 0 2.5-4Z" />
      </svg>
      {mummyCopy[lang].listen}
    </button>
  );
}

function Level({ level, seconds, max }: { level: number; seconds: number; max: number }) {
  return (
    <div className="mt-4" aria-hidden="true">
      <div className="h-4 w-full border border-line-strong">
        <div className={`h-full ${level > 0.95 ? "bg-mirchi" : "bg-haldi"}`} style={{ width: `${Math.round(level * 100)}%` }} />
      </div>
      <p className="mt-1 font-mono text-sm tabular-nums text-fg-muted">
        {Math.floor(seconds)}s / {max}s
      </p>
    </div>
  );
}

function RecordPanel(props: { lang: MummyLang; maxSeconds: number; onDone: (pcm: Uint8Array) => void; busy: boolean; chunkSeconds?: number; onChunk?: (pcm: Uint8Array) => void }) {
  const c = mummyCopy[props.lang];
  const rec = useRecorder({
    maxSeconds: props.maxSeconds,
    onDone: props.onDone,
    ...(props.chunkSeconds ? { chunkSeconds: props.chunkSeconds } : {}),
    ...(props.onChunk ? { onChunk: props.onChunk } : {}),
  });
  return (
    <div className="mt-6">
      {rec.state.recording ? (
        <Big onClick={() => void rec.stop()}>
          <span aria-hidden="true" className="size-3 rounded-full bg-mirchi motion-safe:animate-pulse" /> {c.stop}
        </Big>
      ) : (
        <Big onClick={() => void rec.start()} disabled={props.busy}>
          {props.busy ? c.checking : c.record}
        </Big>
      )}
      {rec.state.recording && <Level level={rec.state.level} seconds={rec.state.seconds} max={props.maxSeconds} />}
      {rec.state.error && (
        <p role="alert" className="mt-3 text-lg">
          {rec.state.error === "mic_blocked" ? c.micBlocked : "This browser can't record. Please try Chrome."}
        </p>
      )}
    </div>
  );
}

export function MummySetup() {
  const token = useParams().token ?? "";
  const [s, setS] = useState<MState | null>(null);
  const [problem, setProblem] = useState<"invalid" | "expired" | "network" | null>(null);
  const [expiredChild, setExpiredChild] = useState("");
  const [step, setStep] = useState<Step>("lang");
  const [name, setName] = useState("");
  const [sentence, setSentence] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  const [notes, setNotes] = useState<Notes | null>(null);
  const [style, setStyle] = useState<Style | null>(null);
  const prosody = useRef<Prosody[]>([]);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const transcripts = useRef<string[]>([]);
  const pendingChunks = useRef<Promise<void>[]>([]);
  const previewAudio = useRef<HTMLAudioElement | null>(null);

  const base = `/api/m/${token}`;
  const lang: MummyLang = s?.language === "en" ? "en" : "hi";
  const c = mummyCopy[lang];
  const child = s?.childName ?? "";

  const load = useCallback(async () => {
    const r = await api(`${base}/state`, stateSchema);
    if (!r.ok) {
      if (r.status === 410) {
        setExpiredChild(typeof r.body.childName === "string" ? r.body.childName : "");
        setProblem("expired");
      } else setProblem(r.status === 404 ? "invalid" : "network");
      return null;
    }
    setS(r.data);
    if (r.data.name) setName(r.data.name);
    return r.data;
  }, [base]);

  useEffect(() => {
    void load().then((d) => {
      if (!d) return;
      if (d.notesConfirmed) setStep("manage");
      else if (d.voiceKind === "cloned") setStep("preview");
      else if (d.voiceKind === "stock") setStep("notes");
      else setStep("lang");
    });
  }, [load]);

  useEffect(() => {
    document.documentElement.lang = lang;
  }, [lang]);

  if (problem) {
    const text = problem === "network" ? "No connection. Please check your internet and reload." : fill(mummyCopy.hi[problem], { child: expiredChild || "आपके बच्चे" });
    const textEn = problem === "network" ? "" : fill(mummyCopy.en[problem], { child: expiredChild || "your child" });
    return (
      <Shell>
        <p className="text-2xl leading-snug">{text}</p>
        {textEn && <p className="mt-4 text-xl text-fg-muted" lang="en">{textEn}</p>}
      </Shell>
    );
  }
  if (!s) {
    return (
      <Shell>
        <p className="text-xl" role="status">…</p>
      </Shell>
    );
  }

  const setLang = async (l: MummyLang) => {
    await api(`${base}/language`, ok, { body: { language: l } });
    setS({ ...s, language: l });
    setStep("intro");
  };

  const getCode = async () => {
    if (!name.trim()) {
      setMsg(c.yourName);
      return;
    }
    setMsg(null);
    const r = await api(`${base}/challenge`, z.object({ sentence: z.string() }), { body: { name: name.trim() } });
    if (r.ok) setSentence(r.data.sentence);
    else setMsg(r.message);
  };

  const sendConsent = async (pcm: Uint8Array) => {
    setBusy(true);
    setMsg(null);
    const r = await api(`${base}/consent`, ok, { body: { name: name.trim(), pcm: bytesToBase64(pcm) }, timeoutMs: 40_000 });
    setBusy(false);
    if (r.ok) {
      setMsg(c.consentOk);
      setStep("lines");
      return;
    }
    const advice = typeof r.body.advice === "string" ? r.body.advice : "";
    setMsg(advice ? adviceText(lang, advice) : r.message);
    if (advice === "new_code" || advice === "not_clear") await getCode();
  };

  const sendLines = async (pcm: Uint8Array) => {
    setStep("making");
    setMsg(null);
    const r = await api(`${base}/voice`, ok, { body: { pcm: bytesToBase64(pcm) }, timeoutMs: 60_000 });
    if (r.ok) {
      await load();
      setStep("preview");
      return;
    }
    const advice = typeof r.body.advice === "string" ? r.body.advice : "";
    setMsg(advice ? adviceText(lang, advice) : r.message);
    if (advice === "consent_again") {
      setSentence(null);
      setStep("consent");
    } else setStep("lines");
  };

  const playPreview = async () => {
    setBusy(true);
    setMsg(null);
    try {
      const r = await fetch(`${base}/preview`, { method: "POST", signal: AbortSignal.timeout(40_000) });
      if (!r.ok) {
        const j = (await r.json().catch(() => ({}))) as { message?: string };
        setMsg(j.message ?? "Couldn't play the preview. Try again.");
        return;
      }
      const url = URL.createObjectURL(await r.blob());
      previewAudio.current?.pause();
      previewAudio.current = new Audio(url);
      await previewAudio.current.play().catch(() => undefined);
    } finally {
      setBusy(false);
    }
  };

  const onNotesChunk = (pcm: Uint8Array) => {
    if (pcm.byteLength < 16_000) return;
    const p = api(`${base}/notes/chunk`, z.object({ text: z.string(), prosody: prosodySchema.optional() }), { body: { pcm: bytesToBase64(pcm) }, timeoutMs: 40_000 }).then((r) => {
      if (r.ok && r.data.text) transcripts.current.push(r.data.text);
      if (r.ok && r.data.prosody) prosody.current.push(r.data.prosody);
    });
    pendingChunks.current.push(p);
  };

  const onNotesDone = async () => {
    setStep("notesConfirm");
    setBusy(true);
    setMsg(c.notesReading);
    // onDone fires after the final chunk was queued.
    await new Promise((r) => setTimeout(r, 50));
    await Promise.all(pendingChunks.current);
    pendingChunks.current = [];
    const transcript = transcripts.current.join(" ").trim();
    transcripts.current = [];
    if (transcript.length < 3) {
      setBusy(false);
      setMsg(adviceText(lang, "no_speech"));
      setStep("notes");
      return;
    }
    const stats = prosody.current.slice(0, 12);
    prosody.current = [];
    const r = await api(`${base}/notes/extract`, z.object({ notes: notesSchema, style: styleSchema.nullable().optional() }), { body: { transcript, prosody: stats }, timeoutMs: 45_000 });
    setBusy(false);
    setMsg(null);
    if (r.ok) {
      setNotes(r.data.notes);
      setStyle(r.data.style ?? null);
    }
    else {
      setMsg(r.message);
      setStep("notes");
    }
  };

  const confirmNotes = async () => {
    if (!notes) return;
    setBusy(true);
    const r = await api(`${base}/notes/confirm`, ok, { body: { notes, ...(style ? { style } : {}) } });
    setBusy(false);
    if (r.ok) {
      await load();
      setStep("dodge");
    } else setMsg(r.message);
  };

  const answerDodge = async (agree: boolean) => {
    setBusy(true);
    const subscription = agree ? await subscribeToPush() : null;
    const r = await api(`${base}/dodge-alert`, ok, { body: { agree, subscription } });
    setBusy(false);
    if (!r.ok) {
      setMsg(r.message);
      return;
    }
    if (agree && !subscription) setMsg(lang === "hi" ? "Notifications की अनुमति नहीं मिली, इसलिए हम अभी बता नहीं पाएँगे।" : "Notifications aren't allowed, so we can't tell you yet.");
    await load();
    setStep("manage");
  };

  return (
    <Shell>
      {msg && (
        <p role="status" aria-live="polite" className="mb-6 border-l-4 border-haldi bg-surface p-4 text-lg leading-snug">
          {msg}
        </p>
      )}

      {step === "lang" && (
        <div>
          <h1 className="text-3xl font-light">नमस्ते · Hello</h1>
          <p className="mt-3 text-xl text-fg-muted">भाषा चुनिए · Choose your language</p>
          <div className="mt-8 grid gap-4">
            <Big onClick={() => void setLang("hi")}>हिन्दी</Big>
            <Big tone="line" onClick={() => void setLang("en")}>English</Big>
          </div>
        </div>
      )}

      {step === "intro" && (
        <div>
          <p className="text-2xl leading-snug">{fill(c.intro, { child })}</p>
          <div className="mt-4">
            <Listen lang={lang} prompt="welcome" />
          </div>
          <div className="mt-8 grid gap-4">
            <Big onClick={() => setStep("consent")}>{c.start}</Big>
            <Big
              tone="line"
              onClick={() =>
                void api(`${base}/stock`, ok, { body: {} }).then(async (r) => {
                  if (r.ok) {
                    setMsg(c.stockChosen);
                    await load();
                    setStep("notes");
                  } else setMsg(r.message);
                })
              }
            >
              {c.useStock}
            </Big>
          </div>
        </div>
      )}

      {step === "consent" && (
        <div>
          <label htmlFor="mummy-name" className="text-xl">
            {c.yourName}
          </label>
          <input
            id="mummy-name"
            value={name}
            onChange={(e) => {
              setName(e.target.value);
              setSentence(null);
            }}
            maxLength={40}
            autoComplete="given-name"
            placeholder={c.yourNamePlaceholder}
            className="mt-2 block min-h-14 w-full border border-line-strong bg-bg px-4 text-xl"
          />
          {!sentence ? (
            <div className="mt-6">
              <Big onClick={() => void getCode()}>{c.start}</Big>
            </div>
          ) : (
            <>
              <h2 className="mt-8 text-xl text-fg-muted">{c.consentTitle}</h2>
              <p className="mt-3 border border-line-strong bg-paper p-5 text-2xl leading-relaxed">{sentence}</p>
              <p className="mt-3 text-lg text-fg-muted">{c.consentHelp}</p>
              <div className="mt-3">
                <Listen lang={lang} prompt="consent" />
              </div>
              <RecordPanel lang={lang} maxSeconds={20} busy={busy} onDone={(pcm) => void sendConsent(pcm)} />
            </>
          )}
        </div>
      )}

      {step === "lines" && (
        <div>
          <h1 className="text-2xl leading-snug">{fill(c.linesTitle, { child })}</h1>
          <p className="mt-3 text-lg text-fg-muted">{fill(c.linesHelp, { child })}</p>
          <div className="mt-3">
            <Listen lang={lang} prompt="lines" />
          </div>
          <RecordPanel lang={lang} maxSeconds={14} busy={busy} onDone={(pcm) => void sendLines(pcm)} />
        </div>
      )}

      {step === "making" && (
        <p className="text-2xl" role="status">
          {c.making}
        </p>
      )}

      {step === "preview" && (
        <div>
          <h1 className="text-2xl">{c.previewTitle}</h1>
          <div className="mt-6 grid gap-4">
            <Big onClick={() => void playPreview()} disabled={busy}>
              {busy ? "…" : c.previewPlay}
            </Big>
            <Big tone="line" onClick={() => setStep(s.notesConfirmed ? "manage" : "notes")}>
              {c.previewYes}
            </Big>
            <button type="button" className="min-h-12 text-lg underline underline-offset-4" onClick={() => setStep("lines")}>
              {c.previewNo}
            </button>
          </div>
        </div>
      )}

      {step === "notes" && (
        <div>
          <h1 className="text-2xl leading-snug">{fill(c.notesTitle, { child })}</h1>
          <p className="mt-3 text-lg text-fg-muted">{c.notesHelp}</p>
          <div className="mt-3">
            <Listen lang={lang} prompt="notes" />
          </div>
          <RecordPanel lang={lang} maxSeconds={120} chunkSeconds={25} onChunk={onNotesChunk} busy={busy} onDone={() => void onNotesDone()} />
        </div>
      )}

      {step === "notesConfirm" && (
        <div>
          <h1 className="text-2xl">{c.notesConfirmTitle}</h1>
          {notes && (
            <dl className="mt-6 divide-y divide-line border-y border-line">
              {(Object.keys(c.notesFields) as (keyof Notes)[]).map((k) => {
                const v = notes[k];
                const text = Array.isArray(v) ? v.join(", ") : (v ?? "");
                return (
                  <div key={k} className="py-3">
                    <dt className="label">{c.notesFields[k]}</dt>
                    <dd className="mt-1">
                      <input
                        aria-label={c.notesFields[k]}
                        value={text}
                        maxLength={k === "nickname" ? 40 : 300}
                        onChange={(e) => {
                          const val = e.target.value;
                          setNotes({
                            ...notes,
                            [k]: k === "nickname" ? val || null : val.split(",").map((x) => x.trim().slice(0, 80)).filter(Boolean).slice(0, 8),
                          });
                        }}
                        className="block min-h-12 w-full border border-line bg-bg px-3 text-lg"
                      />
                    </dd>
                  </div>
                );
              })}
            </dl>
          )}
          {style && (
            <section aria-labelledby="style-title" className="mt-8">
              <h2 id="style-title" className="text-xl">
                {c.styleTitle}
              </h2>
              <p className="mt-1 text-fg-muted">{c.styleHelp}</p>
              <p className="mt-3 text-lg">
                {[
                  style.pace >= 1.1 ? c.styleRhythm.fast : style.pace <= 0.9 ? c.styleRhythm.slow : c.styleRhythm.steady,
                  style.pausesPerMinute >= 12 ? c.styleRhythm.pausesMany : style.pausesPerMinute <= 5 ? c.styleRhythm.pausesFew : null,
                  style.expressive ? c.styleRhythm.expressive : c.styleRhythm.calm,
                  c.styleRhythm[style.temper],
                ]
                  .filter(Boolean)
                  .join(" · ")}
              </p>
              {(
                [
                  ["phrases", c.stylePhrases],
                  ["interjections", c.styleSounds],
                  ["endearments", c.styleCalls],
                ] as const
              ).map(([k, title]) =>
                style[k].length ? (
                  <div key={k} className="mt-4">
                    <p className="label">{title}</p>
                    <ul className="mt-2 flex flex-wrap gap-2">
                      {style[k].map((x) => (
                        <li key={x} className="flex items-center gap-2 rounded-full border border-line-strong py-1 pl-3 pr-1 text-lg">
                          {x}
                          <button
                            type="button"
                            aria-label={`${c.styleRemove}: ${x}`}
                            onClick={() => setStyle({ ...style, [k]: style[k].filter((y) => y !== x) })}
                            className="grid size-9 place-items-center rounded-full hover:bg-surface"
                          >
                            ×
                          </button>
                        </li>
                      ))}
                    </ul>
                  </div>
                ) : null,
              )}
            </section>
          )}
          <div className="mt-6 grid gap-4">
            <Big onClick={() => void confirmNotes()} disabled={busy || !notes}>
              {c.notesConfirm}
            </Big>
            <Big tone="line" onClick={() => setStep("notes")} disabled={busy}>
              {c.notesRedo}
            </Big>
          </div>
        </div>
      )}

      {step === "dodge" && (
        <div>
          <h1 className="text-2xl leading-snug">{fill(c.dodgeTitle, { child })}</h1>
          <p className="mt-3 text-lg text-fg-muted">{fill(c.dodgeHelp, { child })}</p>
          <div className="mt-3">
            <Listen lang={lang} prompt="dodge" />
          </div>
          <div className="mt-8 grid gap-4">
            <Big onClick={() => void answerDodge(true)} disabled={busy}>
              {c.dodgeYes}
            </Big>
            <Big tone="line" onClick={() => void answerDodge(false)} disabled={busy}>
              {c.dodgeNo}
            </Big>
          </div>
        </div>
      )}

      {step === "manage" && (
        <div>
          <h1 className="text-3xl font-light">{c.doneTitle}</h1>
          <p className="mt-3 text-lg text-fg-muted">{c.doneHelp}</p>
          {s.status === "paused" && <p className="mt-4 border-l-4 border-haldi pl-3 text-lg">{c.paused}</p>}
          <div className="mt-8 grid gap-4">
            {s.voiceKind === "cloned" && (
              <>
                <Big onClick={() => void playPreview()} disabled={busy}>
                  {c.manageHear}
                </Big>
                <Big
                  tone="line"
                  onClick={() => void api(`${base}/pause`, ok, { body: { paused: s.status !== "paused" } }).then(() => load())}
                >
                  {s.status === "paused" ? c.manageResume : c.managePause}
                </Big>
                <Big tone="line" onClick={() => setConfirmDelete(true)}>
                  {c.manageDelete}
                </Big>
              </>
            )}
            <Big tone="line" onClick={() => setStep("notes")}>
              {c.notesRedo}
            </Big>
          </div>
          {confirmDelete && (
            <div role="alertdialog" aria-labelledby="del-title" aria-describedby="del-help" className="mt-8 border-2 border-fg p-5">
              <h2 id="del-title" className="text-2xl">
                {c.deleteConfirmTitle}
              </h2>
              <p id="del-help" className="mt-2 text-lg text-fg-muted">
                {c.deleteConfirmHelp}
              </p>
              <div className="mt-5 grid gap-3">
                <Big
                  onClick={() => {
                    setBusy(true);
                    void api(`${base}/delete-voice`, ok, { body: {} }).then(async (r) => {
                      setBusy(false);
                      setConfirmDelete(false);
                      setMsg(r.ok ? c.deleted : r.message);
                      await load();
                    });
                  }}
                  disabled={busy}
                >
                  {c.deleteYes}
                </Big>
                <Big tone="line" onClick={() => setConfirmDelete(false)}>
                  {c.deleteNo}
                </Big>
              </div>
            </div>
          )}
        </div>
      )}
    </Shell>
  );
}

function Shell({ children }: { children: ReactNode }) {
  return (
    <div className="min-h-dvh bg-bg text-fg">
      <header className="flex items-center gap-2 border-b border-line px-4 py-3">
        <BrandMark size={26} />
        <span className="font-medium">Khaana Khaya?</span>
      </header>
      <main className="mx-auto max-w-lg px-4 py-8">{children}</main>
    </div>
  );
}
