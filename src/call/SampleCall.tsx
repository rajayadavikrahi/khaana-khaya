import { useEffect, useRef, useState } from "react";
import { z } from "zod";

const sampleSchema = z.object({ lang: z.string(), seconds: z.number(), cues: z.array(z.object({ start: z.number(), who: z.enum(["mummy", "you"]), text: z.string() })) });

/** Played when the day's credit cap is reached. Clearly a recording of a real call, never presented as live. */
export function SampleCall({ text }: { text: string }) {
  const [cues, setCues] = useState<z.infer<typeof sampleSchema>["cues"]>([]);
  const [now, setNow] = useState(0);
  const audio = useRef<HTMLAudioElement>(null);
  useEffect(() => {
    void fetch("/sample-call.json")
      .then((r) => r.json())
      .then((j: unknown) => {
        const p = sampleSchema.safeParse(j);
        if (p.success) setCues(p.data.cues);
      })
      .catch(() => undefined);
  }, []);
  const shown = cues.filter((c) => c.start <= now).slice(-4);
  return (
    <div className="flex flex-1 flex-col text-left">
      <p className="self-start border border-haldi px-2 py-0.5 font-mono text-[0.625rem] uppercase tracking-[0.1em] text-haldi">Recording, not live</p>
      <p className="mt-4 text-[0.9375rem] leading-snug text-[#e6e8eb]">{text}</p>
      <audio ref={audio} src="/sample-call.m4a" controls preload="none" className="mt-4 w-full" onTimeUpdate={(e) => setNow(e.currentTarget.currentTime)} aria-label="Recording of a real demo call" />
      <div className="mt-4 flex-1 overflow-y-auto" aria-live="polite" aria-label="Captions for the recording">
        {shown.map((c) => (
          <p key={`${c.start}-${c.text}`} className={`mb-2 text-[0.9375rem] leading-snug ${c.who === "mummy" ? "text-[#f2f3f5]" : "text-[#a8adb5]"}`}>
            <span className="font-mono text-[0.625rem] uppercase tracking-[0.08em] text-[#7d838c]">{c.who === "mummy" ? "Mummy" : "Caller"} </span>
            {c.text}
          </p>
        ))}
        {shown.length === 0 && <p className="text-sm text-[#7d838c]">Press play to hear a real call, with captions.</p>}
      </div>
    </div>
  );
}
