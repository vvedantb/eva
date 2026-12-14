import { errorMessage } from "@vvedantb/server";
import {
  isDiskFullErrorText,
  SANDBOX_DISK_FULL_ADVICE,
} from "../_sandbox_runtime/sandboxFiles";

type AssistantReply = {
  role: string;
  content: string;
  isSystemAlert?: boolean;
  isSyntheticTurn?: boolean;
  finishedAt?: number;
  errorType?: string;
  runId?: string;
};

export const PUBLISH_FAILURE_MARKER =
  "but Eva could not publish the branch to GitHub";

/** Which lead-in the delayed-publish alert uses — must contain the marker. */
export type PublishFailureScope = "session" | "chat" | "task";

const PUBLISH_FAILURE_LEAD: Record<PublishFailureScope, string> = {
  session: "Session completed locally",
  chat: "Chat completed locally",
  task: "Task committed locally",
};

/**
 * The error string a workflow posts back through `saveResult` after the
 * assistant reply was already saved. `delayedPublishFailureError` recognises
 * this by the shared marker; a typo in either half used to re-run the generic
 * finaliser and replace the answer with "Error: …".
 */
export function formatDelayedPublishFailureError(
  scope: PublishFailureScope,
  cause: unknown,
): string {
  const detail = errorMessage(cause);
  return `${PUBLISH_FAILURE_LEAD[scope]}, ${PUBLISH_FAILURE_MARKER}. The sandbox was preserved for recovery. ${detail}`;
}

/**
 * A publish failure reported after the assistant reply was already saved.
 *
 * This is not another turn result: treating it as one can overwrite a newer
 * placeholder when the user sends again while the previous branch is pushing.
 * Shared by session, task chat, and project chat (`Session`/`Chat` prefixes).
 */
export function delayedPublishFailureError(
  result: string | null,
  error: string | null,
): string | undefined {
  if (
    result === null ||
    error === null ||
    !error.includes(PUBLISH_FAILURE_MARKER)
  ) {
    return undefined;
  }
  return error;
}

/** Chat alert posted when a turn's branch could not be published. */
export const PUBLISH_FAILURE_ALERT_TITLE = "Failed to publish session branch";

/**
 * The publish failure that followed the last finished turn, or undefined. The
 * alert is a chat row the agent never sees, so without this an agent kept
 * working for 11 turns while each publish failed (carepulse-ts project 12,
 * Dec 2026). `history` is oldest first; the current turn's user message and
 * placeholder, and other alerts, are skipped.
 */
export function lastTurnPublishFailure(
  history: readonly {
    role: string;
    content: string;
    isSystemAlert?: boolean;
    errorDetail?: string;
  }[],
): string | undefined {
  for (let index = history.length - 1; index >= 0; index -= 1) {
    const message = history[index];
    if (message.isSystemAlert === true) {
      if (message.content === PUBLISH_FAILURE_ALERT_TITLE) {
        return message.errorDetail ?? PUBLISH_FAILURE_ALERT_TITLE;
      }
      continue;
    }
    if (message.role === "assistant" && message.content.trim() !== "") {
      return undefined;
    }
  }
  return undefined;
}

/**
 * The message a turn's result should be written to, given the newest messages
 * first.
 *
 * Not simply the newest: a system alert (a draft-PR failure from a previous
 * turn, say) sits as the latest assistant row and used to absorb the next
 * result, so the real reply arrived carrying someone else's errorDetail.
 * Synthetic turns are skipped for the same reason — they are Eva's own
 * continuations, not the bubble the user is waiting on.
 */
export function resultTargetMessage<M extends AssistantReply>(
  newestFirst: readonly M[],
): M | undefined {
  return newestFirst.find((message) => isOwnReply(message));
}

/**
 * The user message a usage-limit retry should restage. Callers still own
 * auth, owner-sticky account rules, and which staging helper to invoke.
 */
export function selectUsageLimitRetryUserMessage<M extends AssistantReply>(
  newestFirst: readonly M[],
): M {
  const reply = resultTargetMessage(newestFirst);
  if (
    reply === undefined ||
    reply.errorType !== "rate_limit" ||
    reply.finishedAt === undefined
  ) {
    throw new Error("The last turn did not fail on a usage limit");
  }
  const userMessage = newestFirst.find((message) => message.role === "user");
  if (!userMessage) throw new Error("No message to retry");
  return userMessage;
}

/**
 * Empty, unfinished assistant bubbles other than the target.
 *
 * A system alert sitting on top made the placeholder logic stage a second
 * bubble, leaving a "Working…" row that never resolved. Only empty and
 * unfinished rows qualify: anything with content or a finishedAt is real output.
 */
export function orphanPlaceholderMessages<M extends AssistantReply>(
  newestFirst: readonly M[],
  target: M,
): M[] {
  return newestFirst.filter(
    (message) =>
      message !== target &&
      isOwnReply(message) &&
      message.content === "" &&
      message.finishedAt === undefined,
  );
}

/** Default assistant bubble text when the caller does not override it. */
export function assistantReplyContent(args: {
  success: boolean;
  result: string | null;
  error: string | null;
}): string {
  if (args.success) return args.result || "I couldn't process your message.";
  const error = args.error || "Unknown error during execution.";
  return isDiskFullErrorText(error)
    ? `Error: Sandbox disk is full. ${SANDBOX_DISK_FULL_ADVICE}\n\n${error}`
    : `Error: ${error}`;
}

function isOwnReply(message: AssistantReply): boolean {
  return (
    message.role === "assistant" &&
    message.isSystemAlert !== true &&
    message.isSyntheticTurn !== true &&
    message.runId === undefined
  );
}
