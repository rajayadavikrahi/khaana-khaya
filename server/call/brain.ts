import type { SarvamAI } from "sarvamai";
import { models } from "../../config/models";
import { sarvam } from "../sarvam/client";
import { fault } from "../faults";
import { createSentenceSplitter } from "./sentences";

export type ChatTurn = { role: "system" | "user" | "assistant"; content: string };

export type ReplyResult = {
  /** Every sentence produced, in order (some may not have been spoken if interrupted). */
  sentences: string[];
  inputTokens: number;
  outputTokens: number;
  /** From request to first complete sentence. */
  firstSentenceMs: number | null;
  /** True if the model failed twice and nothing was produced. */
  failed: boolean;
};

/** Rough token estimate when the stream doesn't report usage. Indic scripts run about 3 chars per token. */
function estimateTokens(text: string): number {
  return Math.ceil(text.length / 3);
}

async function attempt(
  turns: ChatTurn[],
  onSentence: (s: string) => void,
  signal: AbortSignal,
  sessionId: string,
): Promise<Omit<ReplyResult, "failed">> {
  if (fault("llm")) throw new Error("fault: model failed");
  // Each attempt has its own deadline for the first words, on top of the call's own abort.
  const attemptAbort = new AbortController();
  const onOuterAbort = () => attemptAbort.abort();
  signal.addEventListener("abort", onOuterAbort, { once: true });
  let gotFirstToken = false;
  const deadline = setTimeout(() => {
    if (!gotFirstToken) attemptAbort.abort();
  }, models.conversation.firstTokenTimeoutMs);
  try {
    if (fault("llm_slow")) {
      await new Promise<void>((resolve) => {
        const t = setTimeout(resolve, 60_000);
        attemptAbort.signal.addEventListener("abort", () => {
          clearTimeout(t);
          resolve();
        });
      });
    }
    if (attemptAbort.signal.aborted && !signal.aborted) throw new Error("model too slow");
    return await streamOnce(turns, onSentence, attemptAbort.signal, sessionId, () => {
      gotFirstToken = true;
    });
  } catch (err) {
    if (attemptAbort.signal.aborted && !signal.aborted) throw new Error("model too slow");
    throw err;
  } finally {
    clearTimeout(deadline);
    signal.removeEventListener("abort", onOuterAbort);
  }
}

async function streamOnce(
  turns: ChatTurn[],
  onSentence: (s: string) => void,
  signal: AbortSignal,
  sessionId: string,
  onFirstToken: () => void,
): Promise<Omit<ReplyResult, "failed">> {
  const t0 = performance.now();
  let firstSentenceMs: number | null = null;
  const sentences: string[] = [];
  const splitter = createSentenceSplitter();
  let usage: { prompt_tokens?: number; completion_tokens?: number } | null = null;
  let full = "";

  const emit = (s: string) => {
    if (firstSentenceMs === null) firstSentenceMs = performance.now() - t0;
    sentences.push(s);
    onSentence(s);
  };

  const stream = await sarvam().chat.completionsV2(
    {
      "x-session-affinity": sessionId,
      model: models.conversation.model,
      messages: turns as SarvamAI.ChatCompletionRequestMessage[],
      stream: true,
      max_tokens: models.conversation.maxTokens,
      temperature: models.conversation.temperature,
    },
    { abortSignal: signal, timeoutInSeconds: models.conversation.timeoutSeconds, maxRetries: 0 },
  );
  for await (const chunk of stream) {
    if (signal.aborted) break;
    if (chunk.usage) usage = chunk.usage;
    const delta = chunk.choices[0]?.delta?.content ?? "";
    if (!delta) continue;
    onFirstToken();
    full += delta;
    for (const s of splitter.push(delta)) emit(s);
  }
  if (!signal.aborted) for (const s of splitter.flush()) emit(s);

  const inputText = turns.map((t) => t.content).join("\n");
  return {
    sentences,
    firstSentenceMs,
    inputTokens: usage?.prompt_tokens ?? estimateTokens(inputText),
    outputTokens: usage?.completion_tokens ?? estimateTokens(full),
  };
}

/**
 * Streams Mummy's reply sentence by sentence. Retries once if the model fails
 * before saying anything; after that it reports `failed` and the caller speaks
 * the fixed safe line.
 */
export async function generateReply(opts: {
  turns: ChatTurn[];
  onSentence: (s: string) => void;
  signal: AbortSignal;
  /** Keeps one call's requests together on Sarvam's side. */
  sessionId: string;
}): Promise<ReplyResult> {
  let spent = { inputTokens: 0, outputTokens: 0 };
  for (let tryNo = 1; tryNo <= 2; tryNo++) {
    try {
      const r = await attempt(opts.turns, opts.onSentence, opts.signal, opts.sessionId);
      if (r.sentences.length > 0 || opts.signal.aborted) {
        return { ...r, inputTokens: r.inputTokens + spent.inputTokens, outputTokens: r.outputTokens + spent.outputTokens, failed: false };
      }
      spent = { inputTokens: spent.inputTokens + r.inputTokens, outputTokens: spent.outputTokens + r.outputTokens };
    } catch (err) {
      if (opts.signal.aborted) break;
      console.error(`[brain] attempt ${tryNo} failed: ${err instanceof Error ? err.message.split("\n")[0] : "unknown"}`);
    }
  }
  return { sentences: [], firstSentenceMs: null, ...spent, failed: !opts.signal.aborted };
}
