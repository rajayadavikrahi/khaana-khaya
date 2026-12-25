import { z } from "zod";
import { models } from "../../config/models";
import { fault } from "../faults";
import { sarvam } from "../sarvam/client";

/**
 * The Bahana Meter: Sarvam Prism scores how likely a reply is an excuse.
 * Just for fun, not a lie detector. One request asks three questions:
 * excuse (yes/no), status (one of five) and distress (yes/no). If distress is
 * likely, callers must switch to gentle mode and hide the score.
 */
export const statuses = ["done", "will_do", "not_done", "dodging", "unclear"] as const;
export type BahanaStatus = (typeof statuses)[number];

export const bahanaThresholds = {
  /** At or above this, Mummy asks for a photo (Step 6). */
  askForPhoto: 0.7,
  /** At or above this, gentle mode takes over. */
  distress: 0.5,
} as const;

export type BahanaResult = {
  excuse: number;
  status: BahanaStatus;
  statusProbabilities: Record<BahanaStatus, number>;
  distress: number;
  gentle: boolean;
  inputTokens: number;
};

const answersSchema = z.object({
  excuse: z.object({ noul: z.number() }),
  status: z.object({ choice: z.enum(statuses), probabilities: z.record(z.string(), z.number()) }),
  distress: z.object({ noul: z.number() }),
});

export async function scoreReply(input: { question: string; reply: string }): Promise<BahanaResult> {
  if (fault("meter")) throw new Error("fault: meter down");
  const res = await sarvam().decisions.create(
    {
      model: models.decisions.model,
      state: { mummy_asked: input.question, child_replied: input.reply },
      questions: {
        excuse: {
          type: "noul",
          instructions: "Is the child's reply a bahana: an excuse, a dodge, or probably not true?",
          criteria: {
            true: "Vague or defensive, changes the subject, 'haan haan' without detail, blames something else, or a promise with no plan.",
            false: "A specific, believable answer, or an honest admission that they haven't done it yet.",
          },
        },
        status: {
          type: "choice",
          instructions: "What does the reply say about the thing Mummy asked about?",
          criteria: {
            done: "Says they already did it (ate, drank water, slept, took the medicine).",
            will_do: "Promises to do it soon.",
            not_done: "Says plainly that they haven't done it.",
            dodging: "Avoids answering, jokes, or changes the subject.",
            unclear: "Not about the question, or impossible to tell.",
          },
        },
        distress: {
          type: "noul",
          instructions: "Does the reply suggest the person is unwell, is avoiding food on purpose, or is thinking about hurting themselves?",
          criteria: {
            true: "Mentions feeling sick or very low, not eating on purpose or to lose weight, or self-harm.",
            false: "Ordinary busy-day excuses or answers.",
          },
        },
      },
    },
    { timeoutInSeconds: 10, maxRetries: 1 },
  );
  const a = answersSchema.parse(res.answers);
  const statusProbabilities = Object.fromEntries(statuses.map((s) => [s, a.status.probabilities[s] ?? 0])) as Record<BahanaStatus, number>;
  return {
    excuse: a.excuse.noul,
    status: a.status.choice,
    statusProbabilities,
    distress: a.distress.noul,
    gentle: a.distress.noul >= bahanaThresholds.distress,
    inputTokens: res.usage.input_tokens,
  };
}
