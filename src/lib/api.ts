import type { z } from "zod";

export type ApiResult<T> = { ok: true; data: T } | { ok: false; status: number; message: string; body: Record<string, unknown> };

const fallback = "Something went wrong. Please try again.";

/** JSON fetch with a timeout. Never throws; network errors come back as status 0. */
export async function api<S extends z.ZodType>(
  path: string,
  schema: S,
  init: { method?: string; body?: unknown; timeoutMs?: number } = {},
): Promise<ApiResult<z.infer<S>>> {
  try {
    const r = await fetch(path, {
      method: init.method ?? (init.body === undefined ? "GET" : "POST"),
      headers: init.body === undefined ? {} : { "content-type": "application/json" },
      body: init.body === undefined ? null : JSON.stringify(init.body),
      credentials: "same-origin",
      signal: AbortSignal.timeout(init.timeoutMs ?? 20_000),
    });
    const json: unknown = await r.json().catch(() => ({}));
    const body = (json && typeof json === "object" ? json : {}) as Record<string, unknown>;
    if (!r.ok) return { ok: false, status: r.status, message: typeof body.message === "string" ? body.message : fallback, body };
    const parsed = schema.safeParse(json);
    if (!parsed.success) return { ok: false, status: r.status, message: fallback, body };
    return { ok: true, data: parsed.data };
  } catch {
    return { ok: false, status: 0, message: "No connection. Check your internet and try again.", body: {} };
  }
}

export function bytesToBase64(bytes: Uint8Array): string {
  let s = "";
  for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(s);
}
