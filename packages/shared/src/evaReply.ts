import { parseActivityLog } from "./activityTrace";

/** The name and mark Eva shows under in a chat, as a teammate's first name. */
export const EVA_TEAMMATE_NAME = "Eva";

const CODE_FENCE = /^\s*(?:```|~~~)/m;
const DIFF_HEADER = /^(?:diff --git |@@ -\d+(?:,\d+)? \+\d+)/m;

/**
 * Whether an Eva reply is plain text: prose and inline code only. A plain
 * reply shows as a teammate's message (left, Eva avatar and name). A turn
 * with a tool step, a code block, a diff, a card, an output, media or an error
 * keeps the full-width layout. A reply with only an inline code span is plain.
 */
export function isPlainTextReply(reply: {
  content: string;
  activityLog?: string | undefined;
  errorType?: string | undefined;
  hasMedia?: boolean;
  hasCards?: boolean;
}): boolean {
  if (reply.content.trim() === "") return false;
  if (reply.errorType !== undefined) return false;
  if (reply.hasMedia === true || reply.hasCards === true) return false;
  if (CODE_FENCE.test(reply.content) || DIFF_HEADER.test(reply.content)) {
    return false;
  }
  return parseActivityLog(reply.activityLog).every(
    (step) => step.type === "response",
  );
}
