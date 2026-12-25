import { useEffect, useState } from "react";
import { z } from "zod";

const healthSchema = z.object({ ok: z.boolean(), services: z.record(z.string(), z.string()) });
type Health = z.infer<typeof healthSchema>;

export function HomePage() {
  const [health, setHealth] = useState<Health | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    fetch("/api/health")
      .then((r) => r.json())
      .then((json: unknown) => setHealth(healthSchema.parse(json)))
      .catch(() => setError("The server is not running. Start it with: bun run dev"));
  }, []);

  return (
    <main className="mx-auto max-w-xl px-4 py-16 font-sans">
      <h1 className="text-5xl font-light tracking-tight">Khaana khaya?</h1>
      <p className="mt-4 text-neutral-600">Project shell. The real page arrives in Step 3.</p>
      <section className="mt-10" aria-live="polite">
        <h2 className="font-mono text-xs uppercase tracking-widest text-neutral-500">Server status</h2>
        {error && <p className="mt-2 text-red-700">{error}</p>}
        {!error && !health && <p className="mt-2">Checking…</p>}
        {health && (
          <ul className="mt-2 space-y-1">
            {Object.entries(health.services).map(([name, state]) => (
              <li key={name} className="flex justify-between border-b border-neutral-200 py-1">
                <span>{name}</span>
                <span>{state === "configured" ? "configured" : "not set up"}</span>
              </li>
            ))}
          </ul>
        )}
      </section>
    </main>
  );
}
