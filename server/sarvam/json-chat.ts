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
  let inputTokens = 0;
  let outputTokens = 0;
  let lastError: unknown = null;
  // One retry with more room if the model's JSON comes back cut off or malformed.
  for (const maxTokens of [opts.maxTokens, opts.maxTokens * 2]) {
    const res = await sarvam().chat.completionsV2(
      {
        model: opts.model as SarvamAI.V2ModelIds,
        messages: [
          { role: "system", content: opts.system },
          { role: "user", content: opts.user },
        ] as SarvamAI.ChatCompletionRequestMessage[],
        max_tokens: maxTokens,
        temperature: 0.2,
        response_format: { type: "json_schema", json_schema: { name: opts.name, schema: jsonSchema, strict: true } },
      },
      { timeoutInSeconds: opts.timeoutSeconds ?? 30, maxRetries: 1 },
    );
    inputTokens += res.usage?.prompt_tokens ?? 0;
    outputTokens += res.usage?.completion_tokens ?? 0;
    const text = res.choices[0]?.message?.content ?? "";
    const start = text.indexOf("{");
    const end = text.lastIndexOf("}");
    try {
      if (start < 0 || end <= start) throw new Error("no JSON object in the reply");
      const value = opts.schema.parse(JSON.parse(text.slice(start, end + 1)));
      return { value, inputTokens, outputTokens };
    } catch (err) {
      lastError = err;
    }
  }
  throw lastError instanceof Error ? lastError : new Error("The model's JSON couldn't be read");
}
