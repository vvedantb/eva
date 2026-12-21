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

export type PublishFailureScope = "session" | "chat" | "task";

const PUBLISH_FAILURE_LEAD: Record<PublishFailureScope, string> = {
  session: "Session completed locally",
  chat: "Chat completed locally",
  task: "Task committed locally",
};

export function formatDelayedPublishFailureError(
  scope: PublishFailureScope,
  cause: unknown,
): string {
  const detail = errorMessage(cause);
  return `${PUBLISH_FAILURE_LEAD[scope]}, ${PUBLISH_FAILURE_MARKER}. The sandbox was preserved for recovery. ${detail}`;
}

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

export const PUBLISH_FAILURE_ALERT_TITLE = "Failed to publish session branch";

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

export function resultTargetMessage<M extends AssistantReply>(
  newestFirst: readonly M[],
): M | undefined {
  return newestFirst.find((message) => isOwnReply(message));
}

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
