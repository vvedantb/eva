import type { api } from "@eva/backend";
import type { FunctionReturnType } from "convex/server";

type TurnShapeMessage = {
  _id: string;
  role: string;
  content: string;
  isSystemAlert?: boolean;
  finishedAt?: number;
};

type ChatTurnStatus = NonNullable<
  FunctionReturnType<typeof api.turns.getChatStatus>
>;

export function isChatTurnExecuting({
  status,
  messages,
}: {
  status: ChatTurnStatus | null | undefined;
  messages: ReadonlyArray<TurnShapeMessage> | undefined;
}): boolean {
  if (status === undefined) return isAssistantTurnInProgress(messages ?? []);
  if (status === null) return false;
  if (status.source !== "durable" || status.placeholderMessageId === undefined) {
    return true;
  }
  const reply = messages?.find((m) => m._id === status.placeholderMessageId);
  return reply?.finishedAt === undefined;
}

function isAssistantTurnInProgress(
  messages: ReadonlyArray<TurnShapeMessage>,
): boolean {
  for (let i = messages.length - 1; i >= 0; i--) {
    const message = messages[i];
    if (!message || message.isSystemAlert) continue;
    return (
      message.role === "assistant" &&
      !message.content &&
      message.finishedAt === undefined
    );
  }
  return false;
}
