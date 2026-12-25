import { SarvamAIError } from "sarvamai";
import { z } from "zod";

/** A Sarvam error reduced to the parts we can show or act on. Never includes request bodies. */
export type SarvamFailure = {
  status: number | null;
  code: string | null;
  message: string;
  failureReasons: string[];
  failedChecks: string[];
};

const detailSchema = z
  .object({
    code: z.union([z.string(), z.number()]).optional(),
    error_code: z.string().optional(),
    message: z.string().optional(),
    failure_reasons: z.array(z.string()).optional(),
    failed_checks: z.array(z.string()).optional(),
  })
  .loose();

/** Sarvam nests details under different keys on different endpoints; look in each. */
function findDetail(body: unknown): z.infer<typeof detailSchema> {
  const candidates: unknown[] = [body];
  if (body && typeof body === "object") {
    const b = body as Record<string, unknown>;
    candidates.push(b.error, b.detail, b.data);
  }
  const merged: z.infer<typeof detailSchema> = {};
  for (const c of candidates) {
    const r = detailSchema.safeParse(c);
    if (r.success) Object.assign(merged, Object.fromEntries(Object.entries(r.data).filter(([, v]) => v !== undefined)));
  }
  return merged;
}

export function describeSarvamError(err: unknown): SarvamFailure {
  if (err instanceof SarvamAIError) {
    const d = findDetail(err.body);
    const code = d.error_code ?? (d.code === undefined ? null : String(d.code));
    return {
      status: err.statusCode ?? null,
      code,
      message: d.message ?? err.message.split("\n")[0] ?? "Sarvam error",
      failureReasons: d.failure_reasons ?? [],
      failedChecks: d.failed_checks ?? [],
    };
  }
  return { status: null, code: null, message: err instanceof Error ? err.message : String(err), failureReasons: [], failedChecks: [] };
}

export function isTierLimit(f: SarvamFailure): boolean {
  return f.status === 403 && (f.code === "TIER_LIMIT_REACHED" || /tier[_ ]limit/i.test(f.message));
}
