import { Hono } from "hono";
import { z } from "zod";
import { teleManas } from "../../config/helplines";
import { pricingInr } from "../../config/pricing";
import { scoreReply } from "../bahana/meter";
import { addCredits, creditsLeftToday } from "../guard/credits";
import { allowBahanaCheck } from "../guard/rate-limit";
import { clientIp, originAllowed } from "../guard/request";

const body = z.object({
  reply: z.string().trim().min(2, { error: "Type a reply first." }).max(200, { error: "Keep it under 200 characters." }),
});

/** Landing page: "Try the Bahana Meter". The question is fixed; the reply is the visitor's. */
const landingQuestion = "Khaana khaya?";

export const bahanaRoutes = new Hono();

bahanaRoutes.post("/check", async (c) => {
  if (!originAllowed(c)) return c.json({ error: "forbidden_origin", message: "Open this from the Khaana Khaya website." }, 403);
  const parsed = body.safeParse(await c.req.json().catch(() => null));
  if (!parsed.success) return c.json({ error: "invalid", message: parsed.error.issues[0]?.message ?? "Invalid reply." }, 400);

  if ((await creditsLeftToday()) <= 0) {
    return c.json({ error: "credit_cap", message: "The meter has used up today's free checks. Try again tomorrow." }, 503);
  }
  const limit = await allowBahanaCheck(clientIp(c));
  if (!limit.ok) {
    return c.json({ error: "rate_limited", message: "That's a lot of excuses for one day. Try again tomorrow." }, 429);
  }

  const r = await scoreReply({ question: landingQuestion, reply: parsed.data.reply });
  await addCredits((r.inputTokens / 1e6) * pricingInr.prismPerMillionTokens);

  if (r.gentle) {
    return c.json({ gentle: true, helpline: { name: teleManas.name, numbers: [teleManas.shortNumber, teleManas.tollFree], description: teleManas.description } });
  }
  return c.json({ gentle: false, excuse: r.excuse, status: r.status });
});
