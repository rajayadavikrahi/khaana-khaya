import { z } from "zod";

export const meSchema = z.object({
  user: z.object({ name: z.string(), email: z.string(), image: z.string().nullable() }),
  adultConfirmed: z.boolean(),
  profile: z
    .object({
      firstName: z.string().nullable(),
      addressAs: z.enum(["son", "daughter", "neutral"]),
      language: z.string(),
      timeZone: z.string(),
      quietStart: z.string(),
      quietEnd: z.string(),
      dodgeAlertAgreed: z.boolean(),
      shareSummary: z.boolean().default(false),
      userPhone: z.string().nullable(),
      mummyPhone: z.string().nullable(),
    })
    .nullable(),
  mummy: z
    .object({
      status: z.enum(["invited", "active", "paused"]),
      voiceKind: z.enum(["none", "cloned", "stock"]),
      language: z.string(),
      consentGiven: z.boolean(),
      notesConfirmed: z.boolean(),
      dodgeAlertAgreed: z.boolean(),
      linkExpiresAt: z.string(),
    })
    .nullable(),
});
export type Me = z.infer<typeof meSchema>;
export type AppContext = { me: Me; reload: () => Promise<void> };
