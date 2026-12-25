import { useCallback, useEffect, useState, type FormEvent, type ReactNode } from "react";
import { freeTrialDays } from "../../config/plans";
import { Engraving } from "./signin/Engraving";
import { InstallPrompt } from "./InstallPrompt";
import { NavLink, Outlet, useNavigate, useOutletContext } from "react-router";
import { z } from "zod";
import { BrandMark } from "../components/BrandMark";
import { Icon, type IconName } from "../components/Icon";
import { ThemeToggle } from "../components/ThemeToggle";
import { api } from "../lib/api";
import { authClient } from "../lib/auth-client";
import { registerServiceWorker } from "../lib/push";
import { meSchema, type AppContext, type Me } from "./me";

export function useApp(): AppContext {
  return useOutletContext<AppContext>();
}

/** Centred page for sign-in, the 18+ step, loading and errors. */
function Frame({ children }: { children: ReactNode }) {
  return (
    <div className="min-h-dvh bg-bg text-fg">
      <a href="#app-main" className="skip-link">
        Skip to content
      </a>
      <header className="border-b border-line">
        <div className="mx-auto flex max-w-3xl items-center justify-between gap-3 px-4 py-3">
          <a href="/" className="flex items-center gap-2 font-medium">
            <BrandMark size={26} />
            <span>Khaana Khaya?</span>
          </a>
          <div className="flex items-center gap-2">
            <a href="/docs" className="px-2 py-2 text-fg-muted hover:text-fg">
              Help
            </a>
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

const navItems: { to: string; label: string; icon: IconName; end?: boolean }[] = [
  { to: "/app", label: "Home", icon: "home", end: true },
  { to: "/app/history", label: "Calls", icon: "calls" },
  { to: "/app/reminders", label: "Reminders", icon: "clock" },
  { to: "/app/mummy", label: "Mummy", icon: "heart" },
  { to: "/app/plan", label: "Plan", icon: "star" },
  { to: "/app/settings", label: "Settings", icon: "settings" },
];

const side = ({ isActive }: { isActive: boolean }) =>
  `flex min-h-11 items-center gap-3 rounded-xl px-3 transition-colors ${isActive ? "bg-bg text-fg shadow-[0_1px_2px_rgba(23,18,14,0.06)] ring-1 ring-line [&>svg]:text-accent-text" : "text-fg-muted hover:bg-bg/70 hover:text-fg"}`;
const tab = ({ isActive }: { isActive: boolean }) =>
  `relative flex min-h-14 flex-1 flex-col items-center justify-center gap-0.5 text-[0.6875rem] ${isActive ? "text-accent-text before:absolute before:inset-x-4 before:top-0 before:h-0.5 before:rounded-full before:bg-accent" : "text-fg-muted"}`;

/** Signed-in layout: a sidebar on wide screens, a bottom tab bar on phones. */
function AppLayout({ me, children }: { me: Me; children: ReactNode }) {
  const navigate = useNavigate();
  const first = me.profile?.firstName ?? me.user.name.split(" ")[0] ?? "";
  return (
    <div className="min-h-dvh bg-bg text-fg lg:grid lg:grid-cols-[16rem_minmax(0,1fr)]">
      <a href="#app-main" className="skip-link">
        Skip to content
      </a>

      <aside className="sticky top-0 hidden h-dvh flex-col border-r border-line bg-surface px-3 py-5 lg:flex" aria-label="Sidebar">
        <a href="/" className="flex items-center gap-2.5 px-3">
          <BrandMark size={32} />
          <span className="leading-tight">
            <span className="block font-medium">Khaana Khaya?</span>
            <span className="block text-[0.75rem] text-fg-muted">Mummy is on call</span>
          </span>
        </a>
        <nav aria-label="App" className="mt-8 grid gap-1">
          {navItems.map((n) => (
            <NavLink key={n.to} to={n.to} end={n.end ?? false} className={side}>
              <Icon name={n.icon} />
              {n.label}
            </NavLink>
          ))}
        </nav>
        <div className="mt-auto flex min-w-0 flex-col gap-1">
          <a href="/docs" className="flex min-h-11 items-center gap-3 rounded-xl px-3 text-fg-muted hover:bg-bg/70 hover:text-fg">
            <Icon name="book" />
            Help and docs
          </a>
          <div className="mt-3 flex items-center gap-3 border-t border-line px-3 pt-4">
            <span aria-hidden="true" className="grid size-9 shrink-0 place-items-center rounded-full bg-accent font-medium text-ink">
              {first.slice(0, 1).toUpperCase()}
            </span>
            <span className="min-w-0 flex-1">
              <span className="block truncate">{me.user.name}</span>
              <span className="block truncate text-small text-fg-muted">{me.user.email}</span>
            </span>
          </div>
          <div className="mt-2 flex items-center gap-2 px-3">
            <button
              type="button"
              className="flex min-h-11 flex-1 items-center gap-2 text-small text-fg-muted hover:text-fg"
              onClick={() => void authClient.signOut().then(() => navigate("/"))}
            >
              <Icon name="out" size={18} />
              Sign out
            </button>
            <ThemeToggle />
          </div>
        </div>
      </aside>

      <div className="min-w-0">
        <header className="sticky top-0 z-30 border-b border-line bg-bg/90 backdrop-blur lg:hidden">
          <div className="flex items-center justify-between gap-3 px-4 py-2.5">
            <a href="/" className="flex items-center gap-2 font-medium">
              <BrandMark size={26} />
              Khaana Khaya?
            </a>
            <div className="flex items-center gap-1">
              <a href="/docs" className="flex min-h-11 items-center gap-1.5 px-2 text-fg-muted hover:text-fg">
                <Icon name="book" size={18} />
                Help
              </a>
              <ThemeToggle />
            </div>
          </div>
        </header>
        <main id="app-main" tabIndex={-1} className="mx-auto max-w-4xl px-4 pb-28 pt-8 outline-none sm:px-8 lg:pb-16 lg:pt-14">
          <InstallPrompt />
          {children}
        </main>
      </div>

      <nav aria-label="App" className="fixed inset-x-0 bottom-0 z-30 flex border-t border-line bg-bg pb-[env(safe-area-inset-bottom)] lg:hidden">
        {navItems.map((n) => (
          <NavLink key={n.to} to={n.to} end={n.end ?? false} className={tab}>
            <Icon name={n.icon} size={22} />
            {n.label}
          </NavLink>
        ))}
      </nav>
    </div>
  );
}

function SignIn() {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const start = () => {
    setBusy(true);
    setError(null);
    void authClient.signIn.social({ provider: "google", callbackURL: "/app" }).then((r) => {
      if (r.error) {
        setBusy(false);
        setError("Google sign-in didn't start. Please try again.");
      }
    });
  };
  const points: [string, string][] = [
    ["Her voice", "Mummy records half a minute once. Calls sound like her."],
    ["Your times", "Breakfast, lunch, dinner, water, medicine, sleep."],
    ["The Bahana Meter", "Say you ate when you didn't, and she knows."],
    [`${freeTrialDays} days free`, "One call a day at your time. Then Plus."],
  ];
  return (
    <div className="relative min-h-svh overflow-hidden bg-[#0E0B09] text-[#F3E9DA]">
      <Engraving className="absolute inset-x-0 bottom-0 h-[62svh] w-full [mask-image:linear-gradient(to_bottom,transparent,black_18%)] md:inset-0 md:h-full md:[mask-image:none]" />
      <div className="pointer-events-none absolute inset-0 bg-[radial-gradient(70%_60%_at_15%_25%,rgba(14,11,9,0.85),rgba(14,11,9,0.35)_55%,transparent_80%)]" aria-hidden="true" />
      <header className="relative z-10 mx-auto flex max-w-6xl items-center justify-between px-4 py-4 sm:px-6">
        <a href="/" className="flex items-center gap-2.5 text-lg font-medium">
          <BrandMark size={28} />
          <span>Khaana Khaya?</span>
        </a>
        <a href="/docs" className="px-2 py-2 text-[#F3E9DA]/70 hover:text-[#F3E9DA]">
          Help
        </a>
      </header>
      <main id="app-main" tabIndex={-1} className="relative z-10 mx-auto max-w-6xl px-4 pb-[58svh] pt-6 outline-none sm:px-6 sm:pt-10 md:pb-[36svh]">
        <h1 className="max-w-[15ch] text-[clamp(2.4rem,6vw,4.6rem)] font-extralight leading-[0.95] tracking-[-0.045em]">
          Far from home? <span className="text-[#FF8A2E]">Mummy</span> still calls.
        </h1>
        <p className="mt-5 max-w-[46ch] text-lead text-[#F3E9DA]/75">Sign in to set her up: your meal times, her voice, her private link. For adults 18 and over.</p>
        <div className="mt-8 flex flex-wrap items-center gap-4">
          <button type="button" className="btn btn-primary min-h-14 gap-3 px-6 text-lead" disabled={busy} onClick={start}>
            <svg aria-hidden="true" viewBox="0 0 24 24" className="size-5">
              <path fill="#17120E" d="M21.6 12.2c0-.7-.1-1.4-.2-2H12v3.8h5.4a4.6 4.6 0 0 1-2 3v2.5h3.2c1.9-1.7 3-4.3 3-7.3Z" />
              <path fill="#17120E" d="M12 22c2.7 0 5-.9 6.6-2.4l-3.2-2.5c-.9.6-2 1-3.4 1-2.6 0-4.8-1.8-5.6-4.1H3.1v2.6A10 10 0 0 0 12 22Z" opacity=".85" />
              <path fill="#17120E" d="M6.4 14c-.2-.6-.3-1.3-.3-2s.1-1.4.3-2V7.4H3.1A10 10 0 0 0 2 12c0 1.6.4 3.1 1.1 4.6L6.4 14Z" opacity=".7" />
              <path fill="#17120E" d="M12 5.9c1.5 0 2.8.5 3.8 1.5l2.9-2.9A10 10 0 0 0 3.1 7.4L6.4 10C7.2 7.7 9.4 5.9 12 5.9Z" opacity=".55" />
            </svg>
            {busy ? "Opening Google…" : "Continue with Google"}
          </button>
          <p className="max-w-[34ch] text-small text-[#F3E9DA]/60">We only use your name and email. Call audio is never stored. Delete everything any time.</p>
        </div>
        {error && (
          <p role="alert" className="mt-3 text-[#FFB37A]">
            {error}
          </p>
        )}
        <ul className="mt-12 grid max-w-4xl gap-x-10 gap-y-4 sm:grid-cols-2">
          {points.map(([k, v]) => (
            <li key={k} className="text-[0.9375rem]">
              <span className="text-[#F3E9DA]">{k}</span> <span className="text-[#F3E9DA]/55">{v}</span>
            </li>
          ))}
        </ul>
      </main>
    </div>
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
    <AppLayout me={me}>
      <Outlet context={{ me, reload } satisfies AppContext} />
    </AppLayout>
  );
}
