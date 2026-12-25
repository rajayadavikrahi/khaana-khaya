import { useEffect, useRef, useState } from "react";
import { Link, useNavigate, useSearchParams } from "react-router";
import { z } from "zod";
import { Connecting, EndedCall, HangUpIcon, LiveCall, PhoneFrame, PhoneIcon, RoundButton } from "../call/CallUI";
import { RateCall } from "../call/RateCall";
import { useCall } from "../call/useCall";
import { useRingtone } from "../call/useRingtone";
import { BrandMark } from "../components/BrandMark";
import { api } from "../lib/api";

const todaySchema = z.object({ dodges: z.number(), dodgeLimit: z.number(), mummyAlerted: z.boolean(), mummyPhone: z.string().nullable() });

const reminderLabel: Record<string, string> = {
  breakfast: "Breakfast reminder",
  lunch: "Lunch reminder",
  dinner: "Dinner reminder",
  water: "Water reminder",
  medicine: "Medicine reminder",
  sleep: "Sleep reminder",
};

/** A real call for a signed-in user: rings while the server prepares, then talks the moment it's answered. */
export function CallPage() {
  const [params] = useSearchParams();
  const navigate = useNavigate();
  const mode = params.get("mode") === "scheduled" ? "scheduled" : params.get("mode") === "test" ? "test" : "now";
  const reminderId = params.get("reminder");
  const kind = params.get("kind");
  const { state, ring, answer, hangup, toggleMute, sendPhoto } = useCall({ kind: "user", mode, reminderId });
  const [today, setToday] = useState<z.infer<typeof todaySchema> | null>(null);
  const started = useRef(false);

  useEffect(() => {
    if (started.current) return;
    started.current = true;
    void ring();
  }, [ring]);

  useRingtone(state.phase === "ringing");

  useEffect(() => {
    if (state.phase !== "ended") return;
    // The dodge rule runs when the call is saved; give it a moment.
    const t = setTimeout(() => void api("/api/calls/today", todaySchema).then((r) => r.ok && setToday(r.data)), 1500);
    return () => clearTimeout(t);
  }, [state.phase]);

  const later = async () => {
    hangup();
    if (reminderId) await api(`/api/reminders/${reminderId}/later`, z.object({ ok: z.literal(true) }), { body: {} });
    void navigate("/app");
  };

  return (
    <div className="-mx-4 -my-8 bg-ink px-4 py-6 sm:rounded-none">
      <PhoneFrame ringing={state.phase === "ringing"} full>
        {state.phase === "ringing" || state.phase === "idle" ? (
          <div className="flex flex-1 flex-col items-center text-center">
            <p className="font-mono text-[0.6875rem] uppercase tracking-[0.1em] text-[#a8adb5]">{kind && reminderLabel[kind] ? reminderLabel[kind] : "Incoming call"}</p>
            <div className="mt-8">
              <BrandMark size={96} shape="circle" />
            </div>
            <p className="mt-5 text-[2rem] font-light leading-tight tracking-[-0.02em]">Mummy (AI)</p>
            <p className="mt-1 text-[0.9375rem] text-[#a8adb5]" role="status">
              {state.prepared ? "Calling you" : "Connecting…"}
            </p>
            <div className="mt-auto grid w-full grid-cols-2 gap-6 pt-10">
              <RoundButton label="Later" tone="steel" icon={<HangUpIcon />} onClick={() => void later()} ariaLabel="Later: hang up and remind me again" />
              <RoundButton label="Answer" tone="haldi" icon={<PhoneIcon />} onClick={() => void answer()} ariaLabel="Answer Mummy's call" />
            </div>
          </div>
        ) : null}
        {state.phase === "connecting" && <Connecting />}
        {state.phase === "live" && <LiveCall state={state} onHangup={hangup} onMute={toggleMute} onPhoto={sendPhoto} />}
        {state.phase === "ended" && (
          <EndedCall
            state={state}
            onAgain={() => void navigate("/app")}
            againLabel="Back to home"
            extra={
              <>
                {state.callId && state.elapsed >= 10 && !state.gentle && <RateCall callId={state.callId} />}
                {today && today.dodges >= today.dodgeLimit ? (
                <div className="mt-6 border border-[#3d4148] p-4 text-left">
                  <p>
                    That's {today.dodges} dodges today.{today.mummyAlerted ? " The real Mummy has been told." : ""}
                  </p>
                  {today.mummyPhone ? (
                    <a href={`tel:${today.mummyPhone.replace(/[^0-9+]/g, "")}`} className="btn btn-primary mt-3 w-full">
                      Call Mummy now
                    </a>
                  ) : (
                    <Link to="/app/settings" className="mt-2 block underline underline-offset-4">
                      Add Mummy's number for a one-tap call
                    </Link>
                  )}
                </div>
              ) : null}
              </>
            }
          />
        )}
      </PhoneFrame>
    </div>
  );
}
