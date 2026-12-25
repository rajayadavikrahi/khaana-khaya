/**
 * Deliberate failures for testing the failure plans (Step 9). Set KK_FAULTS to
 * a comma list, e.g. KK_FAULTS=cloned_voice,llm. Never active in production.
 */
export type Fault = "cloned_voice" | "all_voices" | "llm" | "llm_slow" | "sarvam_down" | "meter";

export function fault(name: Fault): boolean {
  if (process.env.VERCEL_ENV === "production") return false;
  return (process.env.KK_FAULTS ?? "").split(",").map((s) => s.trim()).includes(name);
}
