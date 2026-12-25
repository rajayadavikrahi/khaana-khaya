import { Link } from "react-router";
import { useApp } from "./AppShell";

export function HomePage() {
  const { me } = useApp();
  const first = me.profile?.firstName ?? me.user.name.split(" ")[0];
  const m = me.mummy;
  return (
    <div>
      <p className="label">Home</p>
      <h1 className="mt-3 text-h2 font-light leading-tight tracking-[-0.03em]">Hi {first}.</h1>
      {!m || m.voiceKind === "none" ? (
        <section className="mt-8 border border-line p-5">
          <h2 className="text-h3 font-light">Mummy isn't set up yet.</h2>
          <p className="mt-2 text-fg-muted">Send her the private link, or use the stock AI voice.</p>
          <Link to="/app/mummy" className="btn btn-haldi mt-4">
            Set up Mummy
          </Link>
        </section>
      ) : (
        <section className="mt-8 border border-line p-5">
          <h2 className="text-h3 font-light">{m.voiceKind === "cloned" ? "Mummy's voice is ready." : "Calls use the stock AI voice."}</h2>
          <Link to="/app/mummy" className="btn btn-line mt-4">
            Mummy's setup
          </Link>
        </section>
      )}
    </div>
  );
}
