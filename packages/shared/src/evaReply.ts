import { parseActivityLog } from "./activityTrace";

export const EVA_TEAMMATE_NAME = "Eva";

const CODE_FENCE = /^\s*(?:```|~~~)/m;
const DIFF_HEADER = /^(?:diff --git |@@ -\d+(?:,\d+)? \+\d+)/m;

export function isPlainTextReply(reply: {
  content: string;
  activityLog?: string | undefined;
  stepsFolded?: true | undefined;
  errorType?: string | undefined;
  hasMedia?: boolean;
  hasCards?: boolean;
}): boolean {
  if (reply.content.trim() === "") return false;
  if (reply.errorType !== undefined || reply.stepsFolded) return false;
  if (reply.hasMedia === true || reply.hasCards === true) return false;
  if (CODE_FENCE.test(reply.content) || DIFF_HEADER.test(reply.content)) {
    return false;
  }
  return parseActivityLog(reply.activityLog).every(
    (step) => step.type === "response",
  );
}
