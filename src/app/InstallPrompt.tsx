import { useEffect, useState } from "react";
import { z } from "zod";
import { BrandMark } from "../components/BrandMark";
import { api } from "../lib/api";
import { pushSupported, subscribeToPush } from "../lib/push";

type InstallEvent = Event & { prompt: () => Promise<void>; userChoice: Promise<{ outcome: "accepted" | "dismissed" }> };

const ok = z.object({ ok: z.literal(true) }).loose();
const DISMISS_KEY = "kk-install-dismissed";

const isPhone = () => /Android|iPhone|iPad|iPod/i.test(navigator.userAgent);
const isIos = () => /iPhone|iPad|iPod/.test(navigator.userAgent);
const isInstalled = () => window.matchMedia("(display-mode: standalone)").matches || (navigator as Navigator & { standalone?: boolean }).standalone === true;

/**
 * On a phone: install the app, then turn on calls. Once both are done,
 * Mummy's calls ring this phone like a real call (full screen, ringtone,
 * vibration) over the internet, with no phone line needed.
 */
export function InstallPrompt() {
  const [deferred, setDeferred] = useState<InstallEvent | null>(null);
  const [installed, setInstalled] = useState(false);
  const [perm, setPerm] = useState<NotificationPermission | "unsupported">("default");
  const [hidden, setHidden] = useState(true);
  const [msg, setMsg] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!isPhone()) return;
    let dismissed = false;
    try {
      dismissed = sessionStorage.getItem(DISMISS_KEY) === "1";
    } catch {
      dismissed = false;
    }
    setInstalled(isInstalled());
    setPerm(pushSupported() ? Notification.permission : "unsupported");
    setHidden(dismissed);
    const onPrompt = (e: Event) => {
      e.preventDefault();
      setDeferred(e as InstallEvent);
    };
    const onInstalled = () => setInstalled(true);
    window.addEventListener("beforeinstallprompt", onPrompt);
    window.addEventListener("appinstalled", onInstalled);
    return () => {
      window.removeEventListener("beforeinstallprompt", onPrompt);
      window.removeEventListener("appinstalled", onInstalled);
    };
  }, []);

  // Nothing left to do: installed and calls on (or this browser can't do push at all).
  if (hidden || (installed && perm === "granted") || (installed && perm === "unsupported")) return null;

  const install = async () => {
    if (!deferred) return;
    await deferred.prompt();
    const choice = await deferred.userChoice;
    if (choice.outcome === "accepted") setInstalled(true);
    setDeferred(null);
  };

  const turnOn = async () => {
    setBusy(true);
    setMsg(null);
    const sub = await subscribeToPush();
    if (!sub) {
      setBusy(false);
      setPerm(pushSupported() ? Notification.permission : "unsupported");
      setMsg(Notification.permission === "denied" ? "Notifications are blocked. Allow them in your phone's settings for this app, then tap again." : "This phone can't take calls here yet.");
      return;
    }
    const r = await api("/api/push/subscribe", ok, { body: { subscription: sub } });
    const t = r.ok ? await api("/api/push/test-call", ok, { body: {} }) : null;
    setBusy(false);
    setPerm("granted");
    setMsg(!r.ok ? r.message : t?.ok ? "Calls are on. We rang this phone once so you know how it looks." : "Calls are on for this phone.");
  };

  const dismiss = () => {
    try {
      sessionStorage.setItem(DISMISS_KEY, "1");
    } catch {
      // Private mode: it just shows again next time.
    }
    setHidden(true);
  };

  const step: 1 | 2 = installed ? 2 : 1;

  return (
    <section aria-labelledby="install-title" className="mb-8 overflow-hidden rounded-2xl border border-brand-line bg-accent-soft">
      <div className="flex items-start gap-4 p-4 sm:p-5">
        <BrandMark size={44} />
        <div className="min-w-0 flex-1">
          <h2 id="install-title" className="text-lead font-medium">
            {step === 1 ? "Get Mummy's calls like a real phone call" : "Last step: let Mummy ring this phone"}
          </h2>
          <ol className="mt-2 space-y-1 text-small">
            <li className={step === 1 ? "font-medium" : "text-fg-muted line-through"}>1. Install Khaana Khaya on this phone</li>
            <li className={step === 2 ? "font-medium" : "text-fg-muted"}>2. Turn on calls: full screen, ringtone and vibration, over the internet</li>
          </ol>
          <div className="mt-3 flex flex-wrap items-center gap-2">
            {step === 1 && deferred && (
              <button type="button" className="btn btn-primary min-h-11" onClick={() => void install()}>
                Install the app
              </button>
            )}
            {step === 1 && !deferred && isIos() && (
              <p className="text-small">
                In Safari, tap <span className="font-medium">Share</span>, then <span className="font-medium">Add to Home Screen</span>. Open it from there.
              </p>
            )}
            {step === 1 && !deferred && !isIos() && <p className="text-small">Open your browser menu and tap <span className="font-medium">Install app</span> or <span className="font-medium">Add to Home screen</span>.</p>}
            {(step === 2 || (!isIos() && perm !== "granted" && perm !== "unsupported")) && perm !== "granted" && (
              <button type="button" className={step === 2 ? "btn btn-primary min-h-11" : "btn btn-line min-h-11"} disabled={busy} onClick={() => void turnOn()}>
                {busy ? "Turning on…" : "Turn on calls"}
              </button>
            )}
            <button type="button" className="min-h-11 px-2 text-small text-fg-muted underline underline-offset-4" onClick={dismiss}>
              Not now
            </button>
          </div>
          {msg && (
            <p role="status" className="mt-2 text-small">
              {msg}
            </p>
          )}
        </div>
      </div>
    </section>
  );
}
