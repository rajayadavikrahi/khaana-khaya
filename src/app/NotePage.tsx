import { motion, useReducedMotion } from "motion/react";
import { useEffect, useRef, useState } from "react";
import { Link, useParams } from "react-router";
import { z } from "zod";
import { BrandMark } from "../components/BrandMark";
import { Icon } from "../components/Icon";
import { api } from "../lib/api";
import { PageTitle } from "./PageTitle";

const noteSchema = z.object({ text: z.string(), mood: z.enum(["calm", "scold", "happy"]), reminderKind: z.string().nullable(), at: z.string(), audio: z.string() });
const moodWord = { calm: "calm", scold: "not pleased", happy: "happy" } as const;

/** A missed call becomes a voice note in Mummy's voice, made when you open it. */
export function NotePage() {
  const { id = "" } = useParams();
  const reduce = useReducedMotion() ?? false;
  const [note, setNote] = useState<z.infer<typeof noteSchema> | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [playing, setPlaying] = useState(false);
  const audio = useRef<HTMLAudioElement | null>(null);
  const url = useRef<string | null>(null);

  useEffect(() => {
    let alive = true;
    void api(`/api/voicenote/${id}`, noteSchema, { timeoutMs: 40_000 }).then((r) => {
      if (!alive) return;
      if (!r.ok) {
        setError(r.message);
        return;
      }
      setNote(r.data);
      const bytes = Uint8Array.from(atob(r.data.audio), (ch) => ch.charCodeAt(0));
      url.current = URL.createObjectURL(new Blob([bytes], { type: "audio/wav" }));
      const a = new Audio(url.current);
      a.onended = () => setPlaying(false);
      audio.current = a;
    });
    return () => {
      alive = false;
      audio.current?.pause();
      if (url.current) URL.revokeObjectURL(url.current);
    };
  }, [id]);

  const toggle = () => {
    const a = audio.current;
    if (!a) return;
    if (playing) {
      a.pause();
      setPlaying(false);
    } else {
      void a.play().then(() => setPlaying(true), () => setPlaying(false));
    }
  };

  return (
    <div>
      <PageTitle title="Mummy left a voice note">
        <p>{note ? `You missed her ${note.reminderKind ?? ""} call at ${new Date(note.at).toLocaleTimeString(undefined, { hour: "numeric", minute: "2-digit" })}. She sounds ${moodWord[note.mood]}.` : error ? "" : "Getting it ready…"}</p>
      </PageTitle>
      {error && (
        <p role="alert" className="mt-6">
          {error}
        </p>
      )}
      {note && (
        <section className="mt-8 flex flex-col items-center rounded-3xl border border-line bg-surface p-8 text-center">
          <div className="relative">
            {playing && !reduce && (
              <motion.span aria-hidden="true" className="absolute inset-0 rounded-full bg-accent" initial={{ scale: 1, opacity: 0.4 }} animate={{ scale: 1.6, opacity: 0 }} transition={{ duration: 1.4, repeat: Infinity }} />
            )}
            <BrandMark size={96} shape="circle" />
          </div>
          <button type="button" onClick={toggle} className="btn btn-primary mt-6 min-h-14 px-8 text-lead" aria-pressed={playing}>
            <Icon name={playing ? "close" : "calls"} />
            {playing ? "Stop" : "Play her note"}
          </button>
          <p className="mt-6 max-w-[40ch] text-lead" lang="hi">
            “{note.text}”
          </p>
          <Link to="/app/call?mode=now" className="btn btn-line mt-8">
            Call her back
          </Link>
        </section>
      )}
    </div>
  );
}
