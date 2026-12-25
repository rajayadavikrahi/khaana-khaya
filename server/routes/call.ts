import { upgradeWebSocket } from "@hono/bun";
import type { ServerWebSocket } from "bun";
import { Hono } from "hono";
import { z } from "zod";
import { findLanguage, type LanguageConfig } from "../../config/languages";
import { limits } from "../../config/limits";
import { fixedLines } from "../../config/scripts";
import { clientMessage, type ServerMessage } from "../../shared/call-protocol";
import { CallSession, type CallSummary } from "../call/session";
import { addCredits, claimCallSlot, creditsLeftToday } from "../guard/credits";
import { allowDemoCall } from "../guard/rate-limit";
import { clientIp, originAllowed } from "../guard/request";
import { issueTicket, redeemTicket, type TicketPayload } from "../guard/ticket";
import { isCloneLanguageCode } from "../sarvam/cloned-voice";
import { openStockVoiceStream } from "../sarvam/stock-voice";

type Vars = { Variables: { ticket: TicketPayload; language: LanguageConfig; releaseSlot: () => Promise<void> } };

/** A demo call costs about ₹1–2. Don't start one with less than this left today. */
const demoCallReserveInr = 3;

/** A language can be used for calls only if it is enabled and has its fixed lines and a stock voice. */
function callableLanguage(id: string): LanguageConfig | null {
  const lang = findLanguage(id);
  if (!lang || !lang.enabled || !lang.stockSpeaker || !(lang.id in fixedLines)) return null;
  return lang;
}

const demoTicketBody = z.object({ lang: z.string().min(2).max(5) });

export const callRoutes = new Hono<Vars>();

callRoutes.post("/demo-ticket", async (c) => {
  if (!originAllowed(c)) return c.json({ error: "forbidden_origin", message: "Open this from the Khaana Khaya website." }, 403);
  const parsed = demoTicketBody.safeParse(await c.req.json().catch(() => null));
  const lang = parsed.success ? callableLanguage(parsed.data.lang) : null;
  if (!lang) return c.json({ error: "invalid_language", message: "Pick Hindi or English for the demo call." }, 400);

  if ((await creditsLeftToday()) < demoCallReserveInr) {
    return c.json({ error: "credit_cap", message: "Today's free demo calls are used up. Please try again tomorrow." }, 503);
  }
  const limit = await allowDemoCall(clientIp(c));
  if (!limit.ok) {
    return c.json(
      { error: "demo_limit", message: `You've had your ${limits.perIp.demoCallsPerDay} free demo calls today. Come back tomorrow, or sign in to set up your own Mummy.` },
      429,
    );
  }
  return c.json({ ticket: issueTicket({ kind: "demo", sub: null, lang: lang.id }), maxSeconds: limits.call.demoMaxSeconds });
});

callRoutes.get(
  "/ws",
  async (c, next) => {
    if (c.req.header("upgrade")?.toLowerCase() !== "websocket") return c.json({ error: "expected_websocket" }, 426);
    if (!originAllowed(c)) return c.json({ error: "forbidden_origin" }, 403);
    const check = await redeemTicket(c.req.query("ticket") ?? "");
    if (!check.ok) return c.json({ error: `ticket_${check.reason}`, message: "This call link has expired. Tap Answer again." }, 401);
    const lang = callableLanguage(check.payload.lang);
    if (!lang) return c.json({ error: "invalid_language" }, 400);
    const release = await claimCallSlot();
    if (!release) return c.json({ error: "server_busy", message: "Mummy is on too many calls right now. Try again in a minute." }, 503);
    c.set("ticket", check.payload);
    c.set("language", lang);
    c.set("releaseSlot", release);
    await next();
  },
  upgradeWebSocket((c) => {
    const ticket = c.get("ticket");
    const language = c.get("language");
    const releaseSlot = c.get("releaseSlot");
    let session: CallSession | null = null;
    let raw: ServerWebSocket<unknown> | null = null;

    const onEnd = (summary: CallSummary) => {
      // One line per call, no transcript or personal data.
      console.log(`[call] ${JSON.stringify(summary)}`);
      void addCredits(summary.costInr).catch((e: unknown) => console.error(`[call] could not record credits: ${String(e)}`));
      void releaseSlot();
    };

    return {
      onOpen(_evt, ws) {
        raw = ws.raw as ServerWebSocket<unknown>;
        const open = () => raw !== null && raw.readyState === 1;
        const transport = {
          json: (msg: ServerMessage) => {
            if (open()) raw?.send(JSON.stringify(msg));
          },
          audio: (pcm: Uint8Array) => {
            if (open()) raw?.send(pcm);
          },
          close: (code: number, reason: string) => {
            if (open()) raw?.close(code, reason);
          },
        };
        const speakerCode = language.cloneCode;
        const stockSpeaker = language.stockSpeaker;
        if (!isCloneLanguageCode(speakerCode) || speakerCode === "as-IN" || !stockSpeaker) {
          transport.json({ t: "ended", reason: "error", text: "This language isn't ready yet." });
          transport.close(1011, "language");
          void releaseSlot();
          return;
        }
        session = new CallSession({
          mode: ticket.kind,
          language,
          nickname: null,
          maxSeconds: ticket.kind === "demo" ? limits.call.demoMaxSeconds : limits.call.maxSeconds,
          voiceKind: "stock",
          openSpeaker: () => openStockVoiceStream({ languageCode: speakerCode, speaker: stockSpeaker }),
          transport,
          onEnd,
        });
        session.start().catch((err: unknown) => {
          console.error(`[call] could not start: ${err instanceof Error ? err.message : String(err)}`);
          transport.json({ t: "ended", reason: "error", text: "Mummy couldn't connect. Please try again in a few minutes." });
          transport.close(1011, "start_failed");
          session?.disconnected();
        });
      },
      onMessage(evt) {
        if (!session) return;
        const data = evt.data;
        if (typeof data === "string") {
          if (data.length > 200) return;
          let json: unknown;
          try {
            json = JSON.parse(data);
          } catch {
            return;
          }
          const msg = clientMessage.safeParse(json);
          if (!msg.success) return;
          if (msg.data.t === "playback_done") session.onPlaybackDone();
          else session.hangup();
          return;
        }
        if (data instanceof Blob) return; // Bun delivers binary as ArrayBuffer; ignore anything else.
        const pcm = new Uint8Array(data);
        if (pcm.byteLength === 0 || pcm.byteLength > limits.call.maxClientFrameBytes || pcm.byteLength % 2 !== 0) return;
        session.onClientAudio(pcm);
      },
      onClose() {
        if (session) session.disconnected();
        else void releaseSlot();
        raw = null;
      },
    };
  }),
);
