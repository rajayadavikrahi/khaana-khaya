import { beforeAll, describe, expect, test } from "bun:test";
import { issueTicket, readTicket } from "../ticket";

beforeAll(() => {
  process.env.CALL_TICKET_SECRET = Buffer.alloc(32, 7).toString("base64");
});

describe("call tickets", () => {
  test("a fresh ticket verifies", () => {
    const t = issueTicket({ kind: "demo", sub: null, lang: "hi", mode: "demo", callId: crypto.randomUUID(), reminderId: null });
    const r = readTicket(t);
    expect(r.ok).toBe(true);
    if (r.ok) expect(r.payload.lang).toBe("hi");
  });

  test("a tampered ticket is rejected", () => {
    const t = issueTicket({ kind: "demo", sub: null, lang: "hi", mode: "demo", callId: crypto.randomUUID(), reminderId: null });
    const [body, sig] = t.split(".");
    const forged = Buffer.from(JSON.stringify({ ...JSON.parse(Buffer.from(body ?? "", "base64url").toString()), kind: "user" })).toString("base64url");
    expect(readTicket(`${forged}.${sig}`)).toEqual({ ok: false, reason: "bad_signature" });
  });

  test("an expired ticket is rejected", () => {
    const t = issueTicket({ kind: "demo", sub: null, lang: "en", mode: "demo", callId: crypto.randomUUID(), reminderId: null }, Date.now() - 5 * 60_000);
    expect(readTicket(t)).toEqual({ ok: false, reason: "expired" });
  });

  test("garbage is rejected without throwing", () => {
    expect(readTicket("not-a-ticket").ok).toBe(false);
    expect(readTicket("a.b.c").ok).toBe(false);
  });
});
