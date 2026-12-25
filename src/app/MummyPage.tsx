import { useState, type FormEvent } from "react";
import { z } from "zod";
import { languages } from "../../config/languages";
import { limits } from "../../config/limits";
import { Chip } from "../components/Chip";
import { api } from "../lib/api";
import { useApp } from "./AppShell";

const linkSchema = z.object({ url: z.string(), expiresAt: z.string() });

function shareText(url: string, lang: string): string {
  return lang === "en"
    ? `Mummy, this app can call me in your voice to remind me to eat, but only if you say yes. Open this link to see how: ${url}`
    : `मम्मी, यह app आपकी आवाज़ में मुझे खाना खाने की याद दिला सकता है, लेकिन सिर्फ़ अगर आप हाँ कहें। यह link खोलिए: ${url}`;
}

export function MummyPage() {
  const { me, reload } = useApp();
  const live = languages.filter((l) => l.enabled);
  const [lang, setLang] = useState(me.mummy?.language ?? me.profile?.language ?? "hi");
  const [dodge, setDodge] = useState(me.profile?.dodgeAlertAgreed ?? false);
  const [userPhone, setUserPhone] = useState(me.profile?.userPhone ?? "");
  const [mummyPhone, setMummyPhone] = useState(me.profile?.mummyPhone ?? "");
  const [link, setLink] = useState<{ url: string; expiresAt: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const m = me.mummy;

  const create = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setMsg(null);
    const r = await api("/api/me/mummy-link", linkSchema, {
      body: { language: lang, dodgeAlertAgreed: dodge, userPhone: userPhone.trim() || null, mummyPhone: mummyPhone.trim() || null },
    });
    setBusy(false);
    if (r.ok) {
      setLink(r.data);
      await reload();
    } else setMsg(r.message);
  };

  const useStock = async () => {
    setBusy(true);
    const r = await api("/api/me/use-stock-voice", z.object({ ok: z.literal(true) }), { body: {} });
    setBusy(false);
    setMsg(r.ok ? "Calls will use the stock AI Mummy voice. Mummy can still record her voice later from her link." : r.message);
    if (r.ok) await reload();
  };

  return (
    <div>
      <h1 className="text-h2 font-light leading-tight tracking-[-0.03em]">Send Mummy her link.</h1>
      <p className="mt-3 max-w-[56ch] text-fg-muted">
        She opens it on her phone, says yes out loud, records about 15 seconds and talks about you. She needs no account. The link works for{" "}
        {limits.setupLink.ttlHours} hours; after setup it becomes her page to pause or delete her voice.
      </p>

      {m && (
        <section aria-label="Setup status" className="mt-8 flex flex-wrap gap-2">
          <Chip tone={m.voiceKind === "cloned" ? "haldi" : "neutral"} dot>
            {m.voiceKind === "cloned" ? (m.status === "paused" ? "Her voice, paused" : "Her voice") : m.voiceKind === "stock" ? "Stock AI voice" : "Waiting for Mummy"}
          </Chip>
          <Chip tone={m.consentGiven ? "haldi" : "neutral"}>{m.consentGiven ? "Consent recorded" : "No consent yet"}</Chip>
          <Chip tone={m.notesConfirmed ? "haldi" : "neutral"}>{m.notesConfirmed ? "Notes confirmed" : "No notes yet"}</Chip>
          <Chip tone={m.dodgeAlertAgreed && me.profile?.dodgeAlertAgreed ? "haldi" : "neutral"}>
            {m.dodgeAlertAgreed && me.profile?.dodgeAlertAgreed ? "Dodge alerts on" : "Dodge alerts off"}
          </Chip>
        </section>
      )}

      <form onSubmit={(e) => void create(e)} className="mt-8 max-w-lg rounded-2xl border border-line p-5" noValidate>
        <fieldset>
          <legend className="font-medium">Her language</legend>
          <div className="mt-2 flex flex-wrap gap-2">
            {live.map((l) => (
              <label key={l.id} className={`cursor-pointer rounded-lg border px-4 py-2 has-[:focus-visible]:outline-3 has-[:focus-visible]:outline-haldi ${lang === l.id ? "border-fg bg-fg text-bg" : "border-line-strong"}`}>
                <input type="radio" name="mummy-lang" value={l.id} checked={lang === l.id} onChange={() => setLang(l.id)} className="sr-only" />
                {l.nativeName}
              </label>
            ))}
          </div>
        </fieldset>

        <label className="mt-6 flex items-start gap-3">
          <input type="checkbox" checked={dodge} onChange={(e) => setDodge(e.target.checked)} className="mt-1 size-5 accent-[#f5b400]" />
          <span>
            If I dodge {limits.dodges.perDayBeforeAlert} times in a day, Mummy can be told with one line. She never sees what I said.
            <span className="block text-small text-fg-muted">She has to agree too, on her page. You can turn this off in Settings.</span>
          </span>
        </label>

        <div className="mt-6 grid gap-4 sm:grid-cols-2">
          <label className="block">
            <span>Mummy's phone</span>
            <input type="tel" inputMode="tel" autoComplete="off" value={mummyPhone} onChange={(e) => setMummyPhone(e.target.value)} placeholder="+91 …" className="mt-1 block min-h-12 w-full rounded-lg border border-line-strong bg-bg px-3" />
            <span className="text-small text-fg-muted">For your one-tap “Call Mummy” button.</span>
          </label>
          <label className="block">
            <span>Your phone</span>
            <input type="tel" inputMode="tel" autoComplete="tel" value={userPhone} onChange={(e) => setUserPhone(e.target.value)} placeholder="+91 …" className="mt-1 block min-h-12 w-full rounded-lg border border-line-strong bg-bg px-3" />
            <span className="text-small text-fg-muted">So her alert can say “Call him?”. Optional.</span>
          </label>
        </div>

        <button type="submit" className="btn btn-primary mt-6" disabled={busy}>
          {busy ? "Making the link…" : m && m.voiceKind !== "none" ? "Make a new link" : "Make her private link"}
        </button>
        {m && m.voiceKind !== "none" && <p className="mt-2 text-small text-fg-muted">A new link replaces the old one. Her voice and notes stay.</p>}
      </form>

      {link && (
        <section aria-label="Her link" className="mt-6 max-w-lg rounded-2xl border border-fg p-5">
          <p className="font-medium">Her link is ready.</p>
          <p className="mt-2 break-all font-mono text-small">{link.url}</p>
          <p className="mt-1 text-small text-fg-muted">Expires {new Date(link.expiresAt).toLocaleString()} if she hasn't started.</p>
          <div className="mt-4 flex flex-wrap gap-3">
            <a className="btn btn-primary" href={`https://wa.me/?text=${encodeURIComponent(shareText(link.url, lang))}`} target="_blank" rel="noopener noreferrer">
              Send on WhatsApp
            </a>
            <button
              type="button"
              className="btn btn-line"
              onClick={() => void navigator.clipboard.writeText(link.url).then(() => setCopied(true), () => setCopied(false))}
            >
              {copied ? "Copied" : "Copy link"}
            </button>
          </div>
        </section>
      )}

      {(!m || m.voiceKind !== "cloned") && (
        <section aria-label="Without her voice" className="mt-10 max-w-lg">
          <h2 className="text-h3 font-light">Mummy can't record?</h2>
          <p className="mt-2 text-fg-muted">Use the stock AI Mummy voice. Reminders, the Bahana Meter and everything else work the same.</p>
          <button type="button" className="btn btn-line mt-4" onClick={() => void useStock()} disabled={busy || m?.voiceKind === "stock"}>
            {m?.voiceKind === "stock" ? "Using the stock voice" : "Use the stock AI voice"}
          </button>
        </section>
      )}

      {msg && (
        <p role="status" className="mt-6 border-l-4 border-haldi pl-3">
          {msg}
        </p>
      )}
    </div>
  );
}
