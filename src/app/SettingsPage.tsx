import { useState, type FormEvent } from "react";
import { Link, useNavigate } from "react-router";
import { z } from "zod";
import { languages } from "../../config/languages";
import { limits } from "../../config/limits";
import { api } from "../lib/api";
import { authClient } from "../lib/auth-client";
import { useApp } from "./AppShell";
import { PhoneCalls } from "./PhoneCalls";

const ok = z.object({ ok: z.literal(true) }).loose();

export function SettingsPage() {
  const { me, reload } = useApp();
  const navigate = useNavigate();
  const p = me.profile;
  const [form, setForm] = useState({
    firstName: p?.firstName ?? "",
    addressAs: p?.addressAs ?? ("neutral" as "son" | "daughter" | "neutral"),
    language: p?.language ?? "hi",
    dodgeAlertAgreed: p?.dodgeAlertAgreed ?? false,
    shareSummary: p?.shareSummary ?? false,
    userPhone: p?.userPhone ?? "",
    mummyPhone: p?.mummyPhone ?? "",
  });
  const [msg, setMsg] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [confirmText, setConfirmText] = useState("");
  const [deleting, setDeleting] = useState(false);
  const [deleteMsg, setDeleteMsg] = useState<string | null>(null);

  const save = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    const r = await api("/api/account/settings", ok, {
      method: "PUT",
      body: { ...form, firstName: form.firstName.trim(), userPhone: form.userPhone.trim() || null, mummyPhone: form.mummyPhone.trim() || null },
    });
    setBusy(false);
    setMsg(r.ok ? "Settings saved." : r.message);
    if (r.ok) await reload();
  };

  const remove = async () => {
    setDeleting(true);
    setDeleteMsg(null);
    const r = await api("/api/account/delete", z.object({ ok: z.literal(true), voiceDeleted: z.boolean().nullable() }), { body: { confirm: confirmText }, timeoutMs: 45_000 });
    if (!r.ok) {
      setDeleting(false);
      setDeleteMsg(r.message);
      return;
    }
    await authClient.signOut().catch(() => undefined);
    void navigate("/");
  };

  return (
    <div>
      <h1 className="text-h2 font-light leading-tight tracking-[-0.03em]">Your settings.</h1>

      <form onSubmit={(e) => void save(e)} className="mt-8 max-w-lg space-y-6" noValidate>
        <label className="block">
          <span>What Mummy calls you (if she gave no nickname)</span>
          <input value={form.firstName} maxLength={40} onChange={(e) => setForm({ ...form, firstName: e.target.value })} className="mt-1 block min-h-12 w-full rounded-lg border border-line-strong bg-bg px-3" />
        </label>
        <fieldset className="">
          <legend>How should Mummy talk to you?</legend>
          <p className="text-small text-fg-muted">Hindi and Marathi verbs change for a son or a daughter.</p>
          <div className="mt-2 flex flex-wrap gap-2">
            {(
              [
                ["son", "As her son"],
                ["daughter", "As her daughter"],
                ["neutral", "Keep it neutral"],
              ] as const
            ).map(([id, label]) => (
              <label key={id} className={`cursor-pointer rounded-lg border px-3 py-2 has-[:focus-visible]:outline-3 has-[:focus-visible]:outline-haldi ${form.addressAs === id ? "border-fg bg-fg text-bg" : "border-line-strong"}`}>
                <input type="radio" name="address-as" className="sr-only" checked={form.addressAs === id} onChange={() => setForm({ ...form, addressAs: id })} />
                {label}
              </label>
            ))}
          </div>
        </fieldset>
        <fieldset>
          <legend>Call language</legend>
          <div className="mt-2 flex flex-wrap gap-2">
            {languages
              .filter((l) => l.enabled)
              .map((l) => (
                <label key={l.id} className={`cursor-pointer rounded-lg border px-4 py-2 has-[:focus-visible]:outline-3 has-[:focus-visible]:outline-haldi ${form.language === l.id ? "border-fg bg-fg text-bg" : "border-line-strong"}`}>
                  <input type="radio" name="lang" className="sr-only" checked={form.language === l.id} onChange={() => setForm({ ...form, language: l.id })} />
                  {l.nativeName}
                </label>
              ))}
          </div>
          <p className="mt-1 text-small text-fg-muted">A language is offered only after a full test call in it has passed.</p>
        </fieldset>
        <label className="flex items-start gap-3">
          <input type="checkbox" checked={form.dodgeAlertAgreed} onChange={(e) => setForm({ ...form, dodgeAlertAgreed: e.target.checked })} className="mt-1 size-5 accent-[#f5b400]" />
          <span>
            Dodge rule: after {limits.dodges.perDayBeforeAlert} dodges in a day, the real Mummy gets one line. Never a transcript.
            <span className="block text-small text-fg-muted">Works only if she agreed too, on her page.</span>
          </span>
        </label>
        <label className="flex items-start gap-3">
          <input type="checkbox" checked={form.shareSummary} onChange={(e) => setForm({ ...form, shareSummary: e.target.checked })} className="mt-1 size-5 accent-[#ff6600]" />
          <span>
            Let Mummy see my week on her page
            <span className="block text-small text-fg-muted">Only counts: calls answered, meals eaten, glasses of water, dodges. Never what you said.</span>
          </span>
        </label>
        <div className="grid gap-4 sm:grid-cols-2">
          <label className="block">
            <span>Mummy's phone</span>
            <input type="tel" value={form.mummyPhone} onChange={(e) => setForm({ ...form, mummyPhone: e.target.value })} className="mt-1 block min-h-12 w-full rounded-lg border border-line-strong bg-bg px-3" />
          </label>
          <label className="block">
            <span>Your phone</span>
            <input type="tel" value={form.userPhone} onChange={(e) => setForm({ ...form, userPhone: e.target.value })} className="mt-1 block min-h-12 w-full rounded-lg border border-line-strong bg-bg px-3" />
          </label>
        </div>
        <button type="submit" className="btn btn-primary" disabled={busy}>
          {busy ? "Saving…" : "Save settings"}
        </button>
        {msg && (
          <p role="status" className="border-l-4 border-haldi pl-3">
            {msg}
          </p>
        )}
      </form>

      <PhoneCalls initialPhone={p?.userPhone ?? ""} />

      <section className="mt-12 max-w-lg border-t border-line pt-8" aria-labelledby="more-title">
        <h2 id="more-title" className="text-h3 font-light">
          More
        </h2>
        <ul className="mt-4 space-y-3">
          <li>
            <Link to="/app/reminders" className="underline underline-offset-4">
              Reminders, quiet hours and notifications
            </Link>
          </li>
          <li>
            <Link to="/app/mummy" className="underline underline-offset-4">
              Mummy's setup and her link
            </Link>
          </li>
          <li>
            <a href="/api/account/export" download className="underline underline-offset-4">
              Export my data (JSON)
            </a>
          </li>
          <li>
            <button
              type="button"
              className="underline underline-offset-4"
              onClick={() => void authClient.signOut().then(() => navigate("/"))}
            >
              Sign out
            </button>
          </li>
        </ul>
      </section>

      <section className="mt-12 max-w-lg rounded-2xl border-2 border-fg p-5" aria-labelledby="delete-title">
        <h2 id="delete-title" className="text-h3 font-light">
          Delete my account
        </h2>
        <p className="mt-2 text-fg-muted">
          This deletes everything: your calls and transcripts, reminders, Mummy's notes, and Mummy's cloned voice from Sarvam. It can't be undone.
        </p>
        <label className="mt-4 block">
          <span>Type DELETE to confirm</span>
          <input value={confirmText} onChange={(e) => setConfirmText(e.target.value)} autoComplete="off" className="mt-1 block min-h-12 w-full rounded-lg border border-line-strong bg-bg px-3" />
        </label>
        <button type="button" className="btn btn-line mt-4" disabled={confirmText !== "DELETE" || deleting} onClick={() => void remove()}>
          {deleting ? "Deleting…" : "Delete everything"}
        </button>
        {deleteMsg && (
          <p role="alert" className="mt-3">
            {deleteMsg}
          </p>
        )}
      </section>
    </div>
  );
}
