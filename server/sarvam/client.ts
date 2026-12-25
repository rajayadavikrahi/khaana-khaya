import { SarvamAIClient } from "sarvamai";
import { env } from "../env";

let cached: { key: string; client: SarvamAIClient } | null = null;

/** Server-only Sarvam client. Throws MissingEnvError if SARVAM_API_KEY is not set. */
export function sarvam(): SarvamAIClient {
  const { SARVAM_API_KEY } = env("sarvam");
  if (cached?.key !== SARVAM_API_KEY) cached = { key: SARVAM_API_KEY, client: new SarvamAIClient({ apiSubscriptionKey: SARVAM_API_KEY }) };
  return cached.client;
}

/** The live sockets take the key again in their connect args. Server-only. */
export function sarvamKey(): string {
  return env("sarvam").SARVAM_API_KEY;
}
