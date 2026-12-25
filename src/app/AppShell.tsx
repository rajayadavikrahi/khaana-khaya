import { useCallback, useEffect, useState, type FormEvent, type ReactNode } from "react";
import { NavLink, Outlet, useNavigate, useOutletContext } from "react-router";
import { z } from "zod";
import { BrandMark } from "../components/BrandMark";
import { ThemeToggle } from "../components/ThemeToggle";
import { api } from "../lib/api";
import { authClient } from "../lib/auth-client";
import { registerServiceWorker } from "../lib/push";
import { meSchema, type AppContext, type Me } from "./me";

export function useApp(): AppContext {
  return useOutletContext<AppContext>();
}

function Frame({ children, nav = false }: { children: ReactNode; nav?: boolean }) {
  const link = ({ isActive }: { isActive: boolean }) => `px-3 py-2 ${isActive ? "bg-fg text-bg" : "text-fg-muted hover:text-fg"}`;
  return (
    <div className="min-h-dvh bg-bg text-fg">
      <a href="#app-main" className="skip-link">
        Skip to content
      </a>
      <header className="border-b border-line">
        <div className="mx-auto flex max-w-3xl items-center justify-between gap-3 px-4 py-3">
          <a href="/" className="flex items-center gap-2 font-medium">
            <BrandMark size={26} />
            <span className="hidden md:inline">Khaana Khaya?</span>
          </a>
          {nav && (
            <nav aria-label="App" className="flex text-[0.875rem] sm:text-[0.9375rem]">
              <NavLink to="/app" end className={link}>
                Home
              </NavLink>
              <NavLink to="/app/history" className={link}>
                Calls
              </NavLink>
              <NavLink to="/app/reminders" className={link}>
                Reminders
              </NavLink>
              <NavLink to="/app/settings" className={link}>
                Settings
              </NavLink>
            </nav>
          )}
          <div className={nav ? "hidden sm:block" : ""}>
            <ThemeToggle />
          </div>
        </div>
      </header>
      <main id="app-main" tabIndex={-1} className="mx-auto max-w-3xl px-4 py-8 outline-none">
        {children}
      </main>
    </div>
  );
}

function SignIn() {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  return (
    <Frame>
      <p className="label">Sign in</p>
      <h1 className="mt-3 text-h2 font-light leading-tight tracking-[-0.03em]">Set up your Mummy.</h1>
      <p className="mt-4 max-w-[46ch] text-fg-muted">
        Sign in with Google to set reminders and send Mummy her private setup link. Khaana Khaya is for adults 18 and over.
      </p>
      <button
        type="button"
        className="btn btn-primary mt-8 min-h-14 px-6 text-lead"
        disabled={busy}
        onClick={() => {
          setBusy(true);
          setError(null);
          void authClient.signIn.social({ provider: "google", callbackURL: "/app" }).then((r) => {
            if (r.error) {
              setBusy(false);
              setError("Google sign-in didn't start. Please try again.");
            }
          });
        }}
      >
        {busy ? "Opening Google…" : "Continue with Google"}
      </button>
      {error && (
        <p role="alert" className="mt-3">
          {error}
        </p>
      )}
      <p className="mt-6 max-w-[50ch] text-small text-fg-muted">
        We only use your name and email to sign you in. Call audio is never stored, and you can delete your account from Settings at any time.
      </p>
    </Frame>
  );
}

function AdultGate({ me, onDone }: { me: Me; onDone: () => Promise<void> }) {
  const [firstName, setFirstName] = useState(me.user.name.split(" ")[0] ?? "");
  const [adult, setAdult] = useState(false);
  const [addressAs, setAddressAs] = useState<"son" | "daughter" | "neutral">("neutral");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (!adult) {
      setError("Khaana Khaya is only for adults. Tick the box if you are 18 or older.");
      return;
    }
    setBusy(true);
    const r = await api("/api/me/adult", z.object({ ok: z.literal(true) }), {
      body: { confirm: true, firstName: firstName.trim(), addressAs, timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone },
    });
    setBusy(false);
    if (r.ok) await onDone();
    else setError(r.message);
  };
  return (
    <Frame>
      <p className="label">One thing first</p>
      <h1 className="mt-3 text-h2 font-light leading-tight tracking-[-0.03em]">Hi {me.user.name.split(" ")[0]}.</h1>
      <form onSubmit={(e) => void submit(e)} className="mt-8 max-w-md" noValidate>
        <label htmlFor="first-name" className="block">
          What does Mummy call you?
        </label>
        <input
          id="first-name"
          value={firstName}
          onChange={(e) => setFirstName(e.target.value)}
          maxLength={40}
          required
          className="mt-2 block min-h-12 w-full border border-line-strong bg-bg px-3"
        />
        <p className="mt-1 text-small text-fg-muted">She can give a nickname later. This is what her setup page calls you.</p>
        <fieldset className="mt-6">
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
              <label key={id} className={`cursor-pointer border px-3 py-2 has-[:focus-visible]:outline-3 has-[:focus-visible]:outline-haldi ${addressAs === id ? "border-fg bg-fg text-bg" : "border-line-strong"}`}>
                <input type="radio" name="address-as" className="sr-only" checked={addressAs === id} onChange={() => setAddressAs(id)} />
                {label}
              </label>
            ))}
          </div>
        </fieldset>
        <label className="mt-6 flex items-start gap-3">
          <input type="checkbox" checked={adult} onChange={(e) => setAdult(e.target.checked)} className="mt-1 size-5 accent-[#f5b400]" />
          <span>I am 18 or older.</span>
        </label>
        {error && (
          <p role="alert" className="mt-4">
            {error}
          </p>
        )}
        <button type="submit" className="btn btn-primary mt-6" disabled={busy || firstName.trim().length === 0}>
          {busy ? "Saving…" : "Continue"}
        </button>
      </form>
    </Frame>
  );
}

const pushMessage = z.object({ type: z.literal("kk-push"), data: z.object({ kind: z.string(), url: z.string() }) });

export function AppShell() {
  const session = authClient.useSession();
  const navigate = useNavigate();
  const [me, setMe] = useState<Me | null>(null);
  const [error, setError] = useState<string | null>(null);

  // If the app is open when Mummy calls, ring full screen.
  useEffect(() => {
    if (!session.data || !("serviceWorker" in navigator)) return;
    void registerServiceWorker();
    const onMessage = (e: MessageEvent<unknown>) => {
      const m = pushMessage.safeParse(e.data);
      if (m.success && m.data.data.kind === "call" && m.data.data.url.startsWith("/app/call")) void navigate(m.data.data.url);
    };
    navigator.serviceWorker.addEventListener("message", onMessage);
    return () => navigator.serviceWorker.removeEventListener("message", onMessage);
  }, [session.data, navigate]);

  const reload = useCallback(async () => {
    const r = await api("/api/me", meSchema);
    if (r.ok) {
      setMe(r.data);
      setError(null);
    } else if (r.status !== 401) setError(r.message);
  }, []);

  useEffect(() => {
    if (session.data) void reload();
  }, [session.data, reload]);

  if (session.isPending || (session.data && !me && !error)) {
    return (
      <Frame>
        <p role="status" className="text-fg-muted">
          Loading…
        </p>
      </Frame>
    );
  }
  if (!session.data) return <SignIn />;
  if (error || !me) {
    return (
      <Frame>
        <p role="alert">{error ?? "Couldn't load your account."}</p>
        <button type="button" className="btn btn-line mt-4" onClick={() => void reload()}>
          Try again
        </button>
      </Frame>
    );
  }
  if (!me.adultConfirmed) return <AdultGate me={me} onDone={reload} />;
  return (
    <Frame nav>
      <Outlet context={{ me, reload } satisfies AppContext} />
    </Frame>
  );
}
