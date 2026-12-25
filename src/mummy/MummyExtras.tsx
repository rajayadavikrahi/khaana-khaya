import { useEffect, useRef, useState } from "react";
import { z } from "zod";
import { fill, mummyExtrasCopy, type MummyLang } from "../../config/mummy-copy";
import { api, bytesToBase64 } from "../lib/api";
import { Big, RecordPanel } from "./ui";

/**
 * Her moods (calm, scolding, happy), new lines any time, and her child's week.
 * Each mood clip becomes the voice for that mood on calls.
 */
type Mood = "calm" | "scold" | "happy";
const allMoods: Mood[] = ["calm", "scold", "happy"];
const ok = z.object({ ok: z.literal(true) }).loose();
const moodNames = { calm: "🙂", scold: "😠", happy: "😄" } as const;

function play(url: string, audio: { current: HTMLAudioElement | null }) {
  audio.current?.pause();
  audio.current = new Audio(url);
  void audio.current.play().catch(() => undefined);
}

export function MoodRecorder({ base, lang, moods, onChange }: { base: string; lang: MummyLang; moods: string[]; onChange: () => Promise<unknown> }) {
  const c = mummyExtrasCopy[lang];
  const [open, setOpen] = useState<Mood | null>(null);
  const [busy, setBusy] = useState<Mood | null>(null);
  const [msg, setMsg] = useState<string | null>(null);
  const audio = useRef<HTMLAudioElement | null>(null);

  const save = async (mood: Mood, pcm: Uint8Array) => {
    setBusy(mood);
    setMsg(null);
    const r = await api(`${base}/mood`, ok, { body: { mood, pcm: bytesToBase64(pcm) }, timeoutMs: 40_000 });
    setBusy(null);
    if (r.ok) {
      setOpen(null);
      await onChange();
    } else setMsg(r.message);
  };
  const preview = async (mood: Mood) => {
    setBusy(mood);
    const res = await fetch(`${base}/mood-preview`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ mood }) });
    setBusy(null);
    if (!res.ok) return;
    play(URL.createObjectURL(await res.blob()), audio);
  };
  const remove = async (mood: Mood) => {
    await api(`${base}/mood-delete`, ok, { body: { mood } });
    await onChange();
  };

  return (
    <div className="mt-6 grid gap-4">
      {allMoods.map((m) => {
        const has = moods.includes(m);
        return (
          <section key={m} className="rounded-2xl border border-line-strong p-4" aria-labelledby={`mood-${m}`}>
            <div className="flex items-center justify-between gap-3">
              <h2 id={`mood-${m}`} className="text-xl">
                <span aria-hidden="true">{moodNames[m]} </span>
                {c.moods[m].name}
              </h2>
              {has && <span className="rounded-full bg-hara/15 px-3 py-1 text-hara-text">{c.saved}</span>}
            </div>
            <p className="mt-1 text-lg text-fg-muted">{c.moods[m].hint}</p>
            {open === m ? (
              <RecordPanel lang={lang} maxSeconds={15} busy={busy === m} onDone={(pcm) => void save(m, pcm)} />
            ) : (
              <div className="mt-3 flex flex-wrap gap-2">
                <button type="button" className="btn btn-primary min-h-12 text-lg" onClick={() => setOpen(m)}>
                  {has ? c.again : c.record}
                </button>
                {has && (
                  <>
                    <button type="button" className="btn btn-line min-h-12 text-lg" disabled={busy === m} onClick={() => void preview(m)}>
                      {busy === m ? "…" : c.listen}
                    </button>
                    <button type="button" className="btn btn-line min-h-12 text-lg" onClick={() => void remove(m)}>
                      {c.remove}
                    </button>
                  </>
                )}
              </div>
            )}
          </section>
        );
      })}
      {msg && (
        <p role="alert" className="text-lg">
          {msg}
        </p>
      )}
    </div>
  );
}

export function MoodStep({ base, lang, moods, onChange, onNext }: { base: string; lang: MummyLang; moods: string[]; onChange: () => Promise<unknown>; onNext: () => void }) {
  const c = mummyExtrasCopy[lang];
  return (
    <div>
      <h1 className="text-2xl leading-snug">{c.moodsTitle}</h1>
      <p className="mt-3 text-lg text-fg-muted">{c.moodsHelp}</p>
      <MoodRecorder base={base} lang={lang} moods={moods} onChange={onChange} />
      <div className="mt-6 grid gap-3">
        <Big onClick={onNext}>{moods.length ? c.moodsNext : c.moodsSkip}</Big>
      </div>
    </div>
  );
}

const summarySchema = z.union([
  z.object({ shared: z.literal(false) }),
  z.object({ shared: z.literal(true), calls: z.number(), mealsEaten: z.number(), water: z.number(), dodges: z.number(), daysWithAMeal: z.number(), lastCall: z.string().nullable() }),
]);

function Week({ base, lang, child }: { base: string; lang: MummyLang; child: string }) {
  const c = mummyExtrasCopy[lang];
  const [w, setW] = useState<z.infer<typeof summarySchema> | null>(null);
  useEffect(() => {
    void api(`${base}/summary`, summarySchema).then((r) => r.ok && setW(r.data));
  }, [base]);
  if (!w) return null;
  return (
    <section aria-labelledby="week-title" className="rounded-2xl border border-line-strong p-4">
      <h2 id="week-title" className="text-xl">
        {fill(c.weekTitle, { child })}
      </h2>
      {w.shared ? (
        <dl className="mt-3 grid grid-cols-2 gap-3">
          {(
            [
              [w.calls, c.weekCalls],
              [w.mealsEaten, c.weekMeals],
              [w.water, c.weekWater],
              [w.dodges, c.weekDodges],
            ] as const
          ).map(([n, label]) => (
            <div key={label} className="rounded-xl bg-surface p-3">
              <dt className="text-lg text-fg-muted">{label}</dt>
              <dd className="text-3xl font-light">{n}</dd>
            </div>
          ))}
        </dl>
      ) : (
        <p className="mt-2 text-lg text-fg-muted">{fill(c.weekHidden, { child })}</p>
      )}
    </section>
  );
}

function NewLines({ base, lang, phrases, onChange }: { base: string; lang: MummyLang; phrases: string[]; onChange: () => Promise<unknown> }) {
  const c = mummyExtrasCopy[lang];
  const [recording, setRecording] = useState(false);
  const [busy, setBusy] = useState(false);
  const [found, setFound] = useState<string[] | null>(null);
  const [keep, setKeep] = useState<string[]>([]);

  const listen = async (pcm: Uint8Array) => {
    setBusy(true);
    const r = await api(`${base}/lines/listen`, z.object({ ok: z.literal(true), lines: z.array(z.string()) }), { body: { pcm: bytesToBase64(pcm) }, timeoutMs: 40_000 });
    setBusy(false);
    setRecording(false);
    const lines = r.ok ? r.data.lines : [];
    setFound(lines);
    setKeep(lines);
  };
  const save = async () => {
    if (!keep.length) return;
    setBusy(true);
    await api(`${base}/lines/save`, ok, { body: { lines: keep } });
    setBusy(false);
    setFound(null);
    await onChange();
  };
  const remove = async (line: string) => {
    await api(`${base}/lines/remove`, ok, { body: { line } });
    await onChange();
  };

  return (
    <section aria-labelledby="lines-title" className="rounded-2xl border border-line-strong p-4">
      <h2 id="lines-title" className="text-xl">
        {c.linesTitle}
      </h2>
      <p className="mt-1 text-lg text-fg-muted">{c.linesHelp}</p>
      {recording ? (
        <RecordPanel lang={lang} maxSeconds={25} busy={busy} onDone={(pcm) => void listen(pcm)} />
      ) : (
        <button type="button" className="btn btn-primary mt-3 min-h-12 text-lg" onClick={() => setRecording(true)}>
          {c.record}
        </button>
      )}
      {found && (
        <div className="mt-4">
          {found.length ? (
            <>
              <p className="text-lg">{c.linesFound}</p>
              <ul className="mt-2 grid gap-2">
                {found.map((l) => (
                  <li key={l}>
                    <label className="flex items-start gap-3 text-lg">
                      <input type="checkbox" className="mt-1.5 size-5 accent-[#ff6600]" checked={keep.includes(l)} onChange={(e) => setKeep(e.target.checked ? [...keep, l] : keep.filter((x) => x !== l))} />
                      {l}
                    </label>
                  </li>
                ))}
              </ul>
              <button type="button" className="btn btn-primary mt-3 min-h-12 text-lg" disabled={busy || !keep.length} onClick={() => void save()}>
                {c.linesSave}
              </button>
            </>
          ) : (
            <p className="text-lg">{c.linesNone}</p>
          )}
        </div>
      )}
      {phrases.length > 0 && (
        <div className="mt-5">
          <p className="text-lg font-medium">{c.yourLines}</p>
          <ul className="mt-2 flex flex-wrap gap-2">
            {phrases.map((p) => (
              <li key={p} className="flex items-center gap-2 rounded-full border border-line-strong py-1 pl-3 pr-1 text-lg">
                {p}
                <button type="button" aria-label={`${c.remove}: ${p}`} onClick={() => void remove(p)} className="grid size-9 place-items-center rounded-full hover:bg-surface">
                  ×
                </button>
              </li>
            ))}
          </ul>
        </div>
      )}
    </section>
  );
}

/** Extra sections on her page once she's set up. */
export function ManageExtras(props: { base: string; lang: MummyLang; child: string; moods: string[]; phrases: string[]; cloned: boolean; onChange: () => Promise<unknown> }) {
  const c = mummyExtrasCopy[props.lang];
  return (
    <div className="mt-8 grid gap-5">
      <Week base={props.base} lang={props.lang} child={props.child} />
      {props.cloned && (
        <section aria-labelledby="moods-title" className="rounded-2xl border border-line-strong p-4">
          <h2 id="moods-title" className="text-xl">
            {c.moodsTitle}
          </h2>
          <p className="mt-1 text-lg text-fg-muted">{c.moodsHelp}</p>
          <MoodRecorder base={props.base} lang={props.lang} moods={props.moods} onChange={props.onChange} />
        </section>
      )}
      <NewLines base={props.base} lang={props.lang} phrases={props.phrases} onChange={props.onChange} />
    </div>
  );
}
