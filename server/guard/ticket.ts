import { createHmac, randomUUID, timingSafeEqual } from "node:crypto";
import { z } from "zod";
import { limits } from "../../config/limits";
import { env } from "../env";
import { redis } from "../redis";

/**
 * Signed, single-use call tickets. The browser gets one from an HTTP endpoint
 * (where limits are checked) and presents it when opening the call socket.
 */
const payloadSchema = z.object({
  kind: z.enum(["demo", "user"]),
  sub: z.string().nullable(),
  lang: z.string().min(2).max(5),
  mode: z.enum(["demo", "now", "scheduled", "test"]),
  callId: z.string().uuid(),
  reminderId: z.string().nullable(),
  /** Reconnecting a dropped call: continue from the saved state. */
  resume: z.boolean().optional(),
  /** Longest this call may last: the plan's limit, or less if the month's allowance is nearly used. */
  maxSeconds: z.number().int().positive().optional(),
  exp: z.number().int(),
  nonce: z.string().uuid(),
});
export type TicketPayload = z.infer<typeof payloadSchema>;

function sign(body: string): string {
  return createHmac("sha256", env("callTicket").CALL_TICKET_SECRET).update(body).digest("base64url");
}

export function issueTicket(input: Omit<TicketPayload, "exp" | "nonce">, now = Date.now()): string {
  const payload: TicketPayload = { ...input, exp: Math.floor(now / 1000) + limits.call.ticketTtlSeconds, nonce: randomUUID() };
  const body = Buffer.from(JSON.stringify(payload)).toString("base64url");
  return `${body}.${sign(body)}`;
}

export type TicketCheck = { ok: true; payload: TicketPayload } | { ok: false; reason: "malformed" | "bad_signature" | "expired" | "used" };

/** Checks signature and expiry only. */
export function readTicket(ticket: string, now = Date.now()): TicketCheck {
  const [body, sig] = ticket.split(".");
  if (!body || !sig || ticket.length > 1024) return { ok: false, reason: "malformed" };
  const expected = Buffer.from(sign(body));
  const given = Buffer.from(sig);
  if (expected.length !== given.length || !timingSafeEqual(expected, given)) return { ok: false, reason: "bad_signature" };
  let json: unknown;
  try {
    json = JSON.parse(Buffer.from(body, "base64url").toString("utf8"));
  } catch {
    return { ok: false, reason: "malformed" };
  }
  const parsed = payloadSchema.safeParse(json);
  if (!parsed.success) return { ok: false, reason: "malformed" };
  if (parsed.data.exp * 1000 < now) return { ok: false, reason: "expired" };
  return { ok: true, payload: parsed.data };
}

/** Signature, expiry, then marks the nonce used in Redis so it can't be replayed. */
export async function redeemTicket(ticket: string): Promise<TicketCheck> {
  const r = readTicket(ticket);
  if (!r.ok) return r;
  const fresh = await redis().set(`ticket:${r.payload.nonce}`, 1, { nx: true, ex: limits.call.ticketTtlSeconds * 2 });
  return fresh === "OK" ? r : { ok: false, reason: "used" };
}
