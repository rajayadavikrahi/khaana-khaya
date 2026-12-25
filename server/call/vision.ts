import { z } from "zod";
import { models } from "../../config/models";
import { pricingInr } from "../../config/pricing";
import { chatJson } from "../sarvam/json-chat";

/** What gemma4 sees on the plate. The photo itself is never stored. */
export const plateSchema = z.object({
  is_food: z.boolean(),
  dish: z.string().max(60),
  state: z.enum(["full_plate", "half_eaten", "empty_plate", "not_a_plate", "unclear"]),
  confidence: z.number().min(0).max(1),
});
export type PlateCheck = z.infer<typeof plateSchema>;

export function validPhotoDataUrl(s: string): boolean {
  return s.length <= models.vision.maxDataUrlChars && /^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+/=]+$/.test(s);
}

export async function checkPlate(dataUrl: string): Promise<{ plate: PlateCheck; costInr: number; tokens: number }> {
  const r = await chatJson({
    model: models.vision.model,
    name: "plate_check",
    schema: plateSchema,
    maxTokens: 300,
    timeoutSeconds: 20,
    system:
      "You check one photo for an app that reminds people to eat. Say whether it shows food or a meal, name the dish in a few plain words (Indian dish names welcome), and whether the plate looks full, half eaten or empty. If it is not food, name what it shows instead. Never comment on the person or their body.",
    user: [
      { type: "text", text: "Is this a photo of food? Reply in the JSON schema." },
      { type: "image_url", image_url: { url: dataUrl, detail: "low" } },
    ],
  });
  // Vision pricing isn't in our price list; count it at the 105B rate so the credit guard stays conservative.
  const costInr = (r.inputTokens / 1e6) * pricingInr.chat105b.inputPerMillionTokens + (r.outputTokens / 1e6) * pricingInr.chat105b.outputPerMillionTokens;
  return { plate: r.value, costInr, tokens: r.inputTokens + r.outputTokens };
}
