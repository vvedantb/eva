import { z } from "zod";
import type { EvaluateAnswer, EvaluateOutcome } from "./schema";

function answerOf(outcome: EvaluateOutcome, id: string): EvaluateAnswer | null {
  if (!outcome.ok) return null;
  const answer: EvaluateAnswer | undefined = outcome.answers[id];
  return answer ?? null;
}

export function readBoolean(
  outcome: EvaluateOutcome,
  id: string,
): number | null {
  const answer = answerOf(outcome, id);
  if (answer === null || answer.type !== "boolean") return null;
  return answer.probability;
}

export function readChoice(
  outcome: EvaluateOutcome,
  id: string,
): { choice: string; probabilities: Record<string, number> } | null {
  const answer = answerOf(outcome, id);
  if (answer === null || answer.type !== "choice") return null;
  return { choice: answer.choice, probabilities: answer.probabilities ?? {} };
}

export function readScore(
  outcome: EvaluateOutcome,
  id: string,
): { score: number; probabilities: Record<string, number> } | null {
  const answer = answerOf(outcome, id);
  if (answer === null || answer.type !== "score") return null;
  return { score: answer.score, probabilities: answer.probabilities ?? {} };
}

const confidenceMetadata = z.object({
  typesafe: z.object({ confidence: z.record(z.string(), z.number()) }),
});

export function readConfidence(
  outcome: EvaluateOutcome,
  id: string,
): number | null {
  if (!outcome.ok) return null;
  const parsed = confidenceMetadata.safeParse(outcome.metadata);
  if (!parsed.success) return null;
  const confidence: number | undefined = parsed.data.typesafe.confidence[id];
  return confidence ?? null;
}
