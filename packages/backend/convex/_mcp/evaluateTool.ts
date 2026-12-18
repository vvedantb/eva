import { toolErrorResult, toolJsonResult } from "@vvedantb/server";
import type { z } from "zod";
import { defineTool, type EvaTool } from "../mcp/registry";
import {
  MAX_IMAGES,
  MAX_LONG_STATE_CHARS,
  MAX_OPTIONS,
  MAX_QUESTIONS,
  MAX_STATE_CHARS,
  evaluateInput,
  evaluateInputShape,
  type EvaluateInput,
  type EvaluateOutcome,
} from "../_jev/schema";

export {
  EVALUATE_MODEL,
  MAX_STATE_CHARS,
  MAX_QUESTIONS,
  MAX_OPTIONS,
  MAX_IMAGES,
  MAX_INSTRUCTION_CHARS,
  MAX_LONG_STATE_CHARS,
  evaluateInput,
  evaluateInputShape,
} from "../_jev/schema";
export type {
  EvaluateInput,
  EvaluateAnswer,
  EvaluateOutcome,
} from "../_jev/schema";

/** Agent-facing message for a failed outcome; never echoes the request. */
export function evaluateErrorMessage(
  outcome: Extract<EvaluateOutcome, { ok: false }>,
): string {
  switch (outcome.errorCode) {
    case "missing_config":
      return `evaluate is not configured: ${outcome.error} Set AI_GATEWAY_API_KEY on the Eva Convex deployment.`;
    case "invalid_request":
      return `evaluate rejected the request: ${outcome.error}`;
    case "provider_error":
      return `evaluate failed (${outcome.retryable ? "retryable" : "not retryable"}): ${outcome.error}`;
  }
}

function describeIssues(error: z.ZodError): string {
  return error.issues
    .map((issue) => `${issue.path.join(".") || "(root)"}: ${issue.message}`)
    .join("; ");
}

export const EVALUATE_DESCRIPTION = `Ask TypeSafe Jev, a fast decision model, typed questions about one piece of state and get answers with probabilities. Use it to classify, rank or filter many similar items (issues, PR titles, log lines, tasks, review comments) with a calibrated number to threshold on, or to apply one rubric identically across items. Do not use it for a one-off judgement you can make yourself, or to generate text: it only answers the questions you define.

Question types, keyed by an id you choose:
- boolean: { "type": "boolean", "instructions": "...", "criteria"?: { "true"?: "...", "false"?: "..." } } -> { "probability": P(true) in [0, 1] }.
- choice: { "type": "choice", "instructions": "...", "criteria": { "optionName": "description or null", ... } } (1 to ${MAX_OPTIONS} options) -> { "choice": "optionName", "probabilities"?: { optionName: p } }.
- score: { "type": "score", "instructions": "...", "criteria": ["lowest level", "next level", ...] } (2 to ${MAX_OPTIONS} ordered levels) -> { "score": position on the scale, "probabilities"?: { level: p } }.
Instructions and criteria are strings or JSON. Write the rubric per call; there are no presets. Narrow, concrete questions beat one broad one.

Example: { "state": "fix: null deref in checkout when cart is empty", "questions": { "isBug": { "type": "boolean", "instructions": "Does this commit message describe a bug fix?" }, "area": { "type": "choice", "instructions": "Which area does it touch?", "criteria": { "frontend": null, "backend": null, "infra": null } } } }

Images (experimental): pass up to ${MAX_IMAGES} PNG or JPEG files as "images": [{ "name": "after", "storageId": "..." }] (storageId from upload_media) and name them in backticks in instructions. Jev is weaker on images than text: ask small, literal questions, one fact per question.

Long state: set "longContext": true (limit 262k tokens, state up to ${MAX_LONG_STATE_CHARS.toLocaleString("en-GB")} characters) only after a normal call fails with max_tokens_exceeded; answers are less reliable.

Limits: state up to ${MAX_STATE_CHARS.toLocaleString("en-GB")} characters serialised, up to ${MAX_QUESTIONS} questions per call, one state per call. To judge many items, loop in \`execute\` with a constant questions object. Returns { model, answers, usage, warnings?, metadata? }; metadata.typesafe.confidence carries Jev's confidence for choice and score answers.

Data goes to Vercel AI Gateway with zero data retention requested. Pass no secrets and no personal data you would not put in a prompt.`;

/**
 * Builds the tool over an injected provider call. `tools.ts` passes the Convex
 * action; tests pass a fake. The handler re-parses with the full schema so the
 * cross-field caps apply before anything leaves the process.
 */
export function evaluateTool(
  run: (input: EvaluateInput) => Promise<EvaluateOutcome>,
): EvaTool {
  return defineTool({
    name: "evaluate",
    description: EVALUATE_DESCRIPTION,
    mutating: false,
    input: evaluateInputShape,
    handler: async (args) => {
      const parsed = evaluateInput.safeParse(args);
      if (!parsed.success) {
        return toolErrorResult(
          `Invalid evaluate input: ${describeIssues(parsed.error)}`,
        );
      }
      const outcome = await run(parsed.data);
      if (!outcome.ok) return toolErrorResult(evaluateErrorMessage(outcome));
      return toolJsonResult({
        model: outcome.model,
        answers: outcome.answers,
        usage: outcome.usage,
        ...(outcome.warnings.length > 0 ? { warnings: outcome.warnings } : {}),
        ...(outcome.metadata !== null ? { metadata: outcome.metadata } : {}),
      });
    },
  });
}
