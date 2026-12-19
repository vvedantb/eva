import { findStreamingTargetMessage } from "./chatStreaming";

export const AVE_COPY = {
  title: "Manager Ave",
  placeholder: "Ask Manager Ave to start or check on agents...",
  emptyTitle: "What should your agents work on?",
  emptyDescription: "Manager Ave starts sessions, quick tasks and projects across your codebases, then reports back here.",
  notSetUpTitle: "Manager Ave is not set up yet",
  notSetUpDescription: "An admin must pick the Ave repo in that repo's settings.",
  newChat: "New chat",
  newChatError: "Couldn't start a new chat",
  loadError: "Manager Ave could not load",
  sendError: "Couldn't send to Manager Ave",
  stopError: "Couldn't stop Manager Ave",
  attachmentsError: "Manager Ave can't read attachments",
  attachmentsHint: "Remove them and send the message as text.",
};

export type AveHeldFollowUp<UserId extends string = string> = { id: string; content: string; userId?: UserId };

export function splitAveFollowUps<
  M extends {
    _id: string;
    role: string;
    content: string;
    userId?: string;
    isSystemAlert?: boolean;
    orchestratorNotification?: boolean;
    systemSender?: object;
    finishedAt?: number;
  },
>(messages: M[], isExecuting: boolean): { transcript: M[]; followUps: AveHeldFollowUp<NonNullable<M["userId"]>>[] } {
  const inFlight = isExecuting ? findStreamingTargetMessage(messages) : undefined;
  if (inFlight === undefined) return { transcript: messages, followUps: [] };
  const inFlightIndex = messages.indexOf(inFlight);
  const transcript: M[] = [];
  const followUps: AveHeldFollowUp<NonNullable<M["userId"]>>[] = [];
  messages.forEach((message, index) => {
    const isFollowUp =
      index > inFlightIndex &&
      message.role === "user" &&
      message.isSystemAlert !== true &&
      message.orchestratorNotification !== true &&
      message.systemSender === undefined;
    if (isFollowUp) followUps.push({ id: message._id, content: message.content, userId: message.userId });
    else transcript.push(message);
  });
  return { transcript, followUps };
}

export function aveHasUnread(
  thread: { status: "idle" | "running"; readAt?: number } | null | undefined,
  messages: readonly { role: "user" | "assistant"; timestamp: number; finishedAt?: number }[] | undefined,
): boolean {
  if (!thread || thread.status !== "idle") return false;
  const last = messages?.[messages.length - 1];
  if (last?.role !== "assistant") return false;
  return (last.finishedAt ?? last.timestamp) > (thread.readAt ?? 0);
}
