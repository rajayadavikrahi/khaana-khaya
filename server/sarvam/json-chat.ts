import type { SarvamAI } from "sarvamai";
import { z } from "zod";
import { sarvam } from "./client";

/** OpenAI-style content parts, which chat v2 accepts (images only as inline data URLs). */
export type ContentPart = { type: "text"; text: string } | { type: "image_url"; image_url: { url: string; detail?: "low" | "high" | "auto" } };

/**
 * A non-streaming chat (v2) call that must answer in a strict JSON schema, made from
 * a Zod schema and validated with the same schema.
 */
export async function chatJson<S extends z.ZodType>(opts: {
  model: string;
  name: string;
  schema: S;
  system: string;
  user: string | ContentPart[];
  maxTokens: number;
  timeoutSeconds?: number;
}): Promise<{ value: z.infer<S>; inputTokens: number; outputTokens: number }> {
  const jsonSchema = z.toJSONSchema(opts.schema, { target: "draft-7" }) as Record<string, unknown>;
  const res = await sarvam().chat.completionsV2(
    {
      model: opts.model as SarvamAI.V2ModelIds,
      messages: [
        { role: "system", content: opts.system },
        { role: "user", content: opts.user },
      ] as SarvamAI.ChatCompletionRequestMessage[],
      max_tokens: opts.maxTokens,
      temperature: 0.2,
      response_format: { type: "json_schema", json_schema: { name: opts.name, schema: jsonSchema, strict: true } },
    },
    { timeoutInSeconds: opts.timeoutSeconds ?? 30, maxRetries: 1 },
  );
  const text = res.choices[0]?.message?.content ?? "";
  const cleaned = text.trim().replace(/^```(?:json)?\s*/i, "").replace(/```$/, "");
  const value = opts.schema.parse(JSON.parse(cleaned));
  return { value, inputTokens: res.usage?.prompt_tokens ?? 0, outputTokens: res.usage?.completion_tokens ?? 0 };
}
