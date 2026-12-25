import { z } from "zod";
import { phone } from "../../config/phone";
import { env } from "../env";

/**
 * A small typed client for the Bolna REST API (bolna.ai). Every response is
 * checked with Zod; error messages never include the key.
 */
export class BolnaError extends Error {
  readonly status: number;
  constructor(status: number, message: string) {
    super(message);
    this.name = "BolnaError";
    this.status = status;
  }
}

async function request<T extends z.ZodType>(method: "GET" | "POST" | "PUT" | "PATCH" | "DELETE", path: string, schema: T, body?: unknown): Promise<z.output<T>> {
  const res = await fetch(`${phone.apiBase}${path}`, {
    method,
    headers: { authorization: `Bearer ${env("phone").BOLNA_API_KEY}`, "content-type": "application/json" },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    signal: AbortSignal.timeout(20_000),
  });
  const text = await res.text();
  let json: unknown = null;
  try {
    json = text ? JSON.parse(text) : null;
  } catch {
    json = null;
  }
  if (!res.ok) {
    const msg = z.object({ message: z.string().optional(), detail: z.unknown().optional(), error: z.unknown().optional() }).safeParse(json);
    const detail = msg.success ? (msg.data.message ?? (typeof msg.data.detail === "string" ? msg.data.detail : JSON.stringify(msg.data.detail ?? msg.data.error ?? ""))) : text.slice(0, 200);
    throw new BolnaError(res.status, `Bolna ${method} ${path.split("?")[0]} failed (${res.status}): ${detail}`);
  }
  const parsed = schema.safeParse(json);
  if (!parsed.success) throw new BolnaError(502, `Bolna ${method} ${path.split("?")[0]} returned an unexpected shape`);
  return parsed.data;
}

export const executionSchema = z
  .object({
    id: z.string(),
    agent_id: z.string().optional(),
    status: z.string(),
    termination_reason: z.string().nullable().optional(),
    conversation_duration: z.coerce.number().nullable().optional(),
    total_cost: z.coerce.number().nullable().optional(),
    transcript: z.string().nullable().optional(),
    answered_by_voice_mail: z.boolean().nullable().optional(),
    error_message: z.string().nullable().optional(),
    context_details: z.record(z.string(), z.unknown()).nullable().optional(),
    telephony_data: z
      .object({
        duration: z.union([z.string(), z.number()]).nullable().optional(),
        hangup_by: z.string().nullable().optional(),
      })
      .partial()
      .nullable()
      .optional(),
  })
  .loose();
export type Execution = z.infer<typeof executionSchema>;

const ok = z.unknown();

export const bolna = {
  createAgent: (body: unknown) => request("POST", "/v2/agent", z.object({ agent_id: z.string() }).loose(), body),
  updateAgent: (id: string, body: unknown) => request("PUT", `/v2/agent/${encodeURIComponent(id)}`, ok, body),
  getAgent: (id: string) => request("GET", `/v2/agent/${encodeURIComponent(id)}`, z.object({ id: z.string().optional() }).loose()),
  call: (body: { agent_id: string; recipient_phone_number: string; user_data: Record<string, string> }) =>
    request("POST", "/call", z.object({ execution_id: z.string(), status: z.string().optional() }).loose(), body),
  execution: (id: string) => request("GET", `/executions/${encodeURIComponent(id)}`, executionSchema),
  listCustomModels: () => request("GET", "/user/model/custom", z.unknown()),
  addCustomModel: (body: { custom_model_name: string; custom_model_url: string; custom_model_key: string; custom_model_family: string; custom_model_languages?: string }) =>
    request("POST", "/user/model/custom", ok, body),
  listCustomTts: () => request("GET", "/user/tts/custom", z.unknown()),
  addCustomTts: (body: { custom_tts_voice: string; custom_tts_model: string; custom_tts_url: string; custom_tts_key: string }) => request("POST", "/user/tts/custom", ok, body),
  deleteCustomTts: (id: string) => request("DELETE", `/user/tts/custom/${encodeURIComponent(id)}`, ok),
  deleteCustomModel: (id: string) => request("DELETE", `/user/model/custom/${encodeURIComponent(id)}`, ok),
  me: () => request("GET", "/user/me", z.object({ wallet: z.coerce.number().optional() }).loose()),
};
