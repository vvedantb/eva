import { toolJsonResult, type toolErrorResult } from "@vvedantb/server";
import { z } from "zod";
import { defineTool, type EvaTool } from "../mcp/registry";
import { APP_PARAM_DESCRIPTION } from "../mcp/toolShared";

/** Kept short on purpose: one line the team can skim on the Feedback page. */
export const SUBMIT_FEEDBACK_SUMMARY_MAX = 500;

export const submitFeedbackInputShape = {
  sentiment: z
    .enum(["positive", "negative"])
    .describe(
      '"negative": the user is frustrated or something went wrong. "positive": the user says something went well.',
    ),
  summary: z
    .string()
    .min(1)
    .max(SUBMIT_FEEDBACK_SUMMARY_MAX)
    .describe(
      "One or two plain sentences: what happened and what the user said about it. No secrets, tokens or personal data.",
    ),
  repoName: z
    .string()
    .optional()
    .describe(
      'Only used outside an Eva sandbox: the repo the feedback is about (e.g. "eva" or "vvedantb/eva"). Ignored inside one.',
    ),
  app: z
    .string()
    .optional()
    .describe(`Only used with repoName. ${APP_PARAM_DESCRIPTION}`),
};

export type SubmitFeedbackInput = z.infer<
  z.ZodObject<typeof submitFeedbackInputShape>
>;

/** Where a stored report shows, or why it was not stored. */
export type SubmitFeedbackOutcome =
  | { kind: "chat"; feedbackId: string }
  | { kind: "external"; feedbackId: string }
  | { kind: "error"; result: ReturnType<typeof toolErrorResult> };

export const SUBMIT_FEEDBACK_DESCRIPTION = `Record feedback about Eva. It shows on Eva's Feedback page. In an Eva chat it also shows as a card under your current reply, where the user can delete it. Outside Eva only the user and Eva admins see it.

Call it when the user clearly shows frustration with Eva (repeated failures, "this is broken", "you keep doing X") or clearly says something went well, or when the user asks you to send feedback. Once per issue: do not call it again for the same problem. Do not call it for neutral messages or your own mistakes the user has not commented on. After you call it, tell the user in one short line that you sent feedback.`;

const SUCCESS_MESSAGE: Record<"chat" | "external", string> = {
  chat: "Shown to the user under your reply. Tell them in one short line that you sent feedback.",
  external:
    "Shown on Eva's Feedback page to the user and Eva admins. Tell the user in one short line that you sent feedback.",
};

/** Builds the tool over an injected store call. `tools.ts` passes the Convex path; tests pass a fake. */
export function submitFeedbackTool(
  run: (input: SubmitFeedbackInput) => Promise<SubmitFeedbackOutcome>,
): EvaTool {
  return defineTool({
    name: "submit_feedback",
    description: SUBMIT_FEEDBACK_DESCRIPTION,
    mutating: true,
    input: submitFeedbackInputShape,
    handler: async (input) => {
      const outcome = await run(input);
      if (outcome.kind === "error") return outcome.result;
      return toolJsonResult({
        feedbackId: outcome.feedbackId,
        status: "submitted",
        message: SUCCESS_MESSAGE[outcome.kind],
      });
    },
  });
}
