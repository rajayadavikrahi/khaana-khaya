import { z } from "zod";

/**
 * Messages on the call WebSocket. Audio travels as binary frames:
 * browser → server is 16 kHz mono linear16 PCM (microphone),
 * server → browser is linear16 PCM at the rate given in `speak_start`.
 */

export const clientMessage = z.discriminatedUnion("t", [
  /** The browser finished playing everything it was sent. */
  z.object({ t: z.literal("playback_done") }),
  z.object({ t: z.literal("hangup") }),
]);
export type ClientMessage = z.infer<typeof clientMessage>;

export const endReason = z.enum(["hangup", "time_up", "error", "server_busy"]);
export type EndReason = z.infer<typeof endReason>;

export const serverMessage = z.discriminatedUnion("t", [
  /** Sockets are open; the call is live. */
  z.object({ t: z.literal("connected"), maxSeconds: z.number(), voice: z.enum(["cloned", "stock"]) }),
  /** Mummy is about to speak this sentence; audio for it follows as binary frames. */
  z.object({ t: z.literal("speak_start"), text: z.string(), sampleRate: z.number() }),
  /** No more audio for now. When playback ends, the browser sends playback_done. */
  z.object({ t: z.literal("speak_end") }),
  /** The microphone is being listened to. */
  z.object({ t: z.literal("listening") }),
  /** Live caption of what the user is saying. */
  z.object({ t: z.literal("you_partial"), text: z.string() }),
  z.object({ t: z.literal("you_final"), text: z.string() }),
  /** Mummy is thinking about a reply. */
  z.object({ t: z.literal("thinking") }),
  /** Bahana Meter for the last answer. Just for fun, not a lie detector. */
  z.object({ t: z.literal("meter"), excuse: z.number(), status: z.enum(["done", "will_do", "not_done", "dodging", "unclear"]) }),
  /** The user may not be okay: the meter and jokes are off. Show the helpline. */
  z.object({ t: z.literal("gentle"), helplineName: z.string(), numbers: z.array(z.string()) }),
  /** Something degraded but the call goes on, e.g. "voice is down, captions only". */
  z.object({ t: z.literal("notice"), text: z.string() }),
  z.object({ t: z.literal("ended"), reason: endReason, text: z.string() }),
]);
export type ServerMessage = z.infer<typeof serverMessage>;
