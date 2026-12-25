import { useCallback, useEffect, useState, type RefObject } from "react";
import { useCall } from "../call/useCall";
import { Device } from "./phone/Device";
import { IosScreen } from "./phone/IosScreen";

/**
 * The hero phone: a burgundy pro phone (Three.js once loaded) whose screen is a
 * real 60-second demo call with a stock AI voice, no login.
 */
type Lang = "hi" | "en";
const REMIND_SECONDS = 30;
const MISSED_AFTER_MS = 40_000;

export function Phone({ answerRef, onMeter }: { answerRef?: RefObject<HTMLButtonElement | null>; onMeter?: (excuse: number | null) => void }) {
  const [lang, setLang] = useState<Lang>("hi");
  const { state, answer, hangup, toggleMute, reset, sendPhoto } = useCall({ kind: "demo", lang });
  const excuse = state.meter?.excuse ?? null;
  useEffect(() => {
    if (excuse !== null) onMeter?.(excuse);
  }, [excuse, onMeter]);

  const [missed, setMissed] = useState<"declined" | "remind" | null>(null);
  const [remindAt, setRemindAt] = useState<number | null>(null);
  const [now, setNow] = useState(() => Date.now());
  const ringing = state.phase === "idle" && !missed;

  // A real phone stops ringing. After 40 s it becomes a missed call.
  useEffect(() => {
    if (!ringing) return;
    const t = setTimeout(() => setMissed("declined"), MISSED_AFTER_MS);
    return () => clearTimeout(t);
  }, [ringing]);

  // "Remind Me" really rings again after 30 seconds.
  useEffect(() => {
    if (remindAt === null) return;
    const id = setInterval(() => {
      const t = Date.now();
      setNow(t);
      if (t >= remindAt) {
        setRemindAt(null);
        setMissed(null);
      }
    }, 250);
    return () => clearInterval(id);
  }, [remindAt]);

  const ringAgain = useCallback(() => {
    setRemindAt(null);
    setMissed(null);
  }, []);

  return (
    <Device ringing={ringing} idle={state.phase === "idle" || state.phase === "ended"}>
      <IosScreen
        state={state}
        lang={lang}
        setLang={setLang}
        missed={missed}
        remindIn={remindAt === null ? 0 : Math.max(0, Math.ceil((remindAt - now) / 1000))}
        answerRef={answerRef}
        actions={{
          answer: () => void answer(),
          hangup,
          toggleMute,
          sendPhoto,
          reset,
          decline: () => setMissed("declined"),
          remind: () => {
            setNow(Date.now());
            setRemindAt(Date.now() + REMIND_SECONDS * 1000);
            setMissed("remind");
          },
          callBack: () => {
            ringAgain();
            void answer();
          },
        }}
      />
    </Device>
  );
}
