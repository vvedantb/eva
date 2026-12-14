import { findStreamingTargetMessage } from "./chatStreaming";

/** Manager Ave's chat copy, the same on web and phone. */
export const AVE_COPY = {
  title: "Manager Ave",
  placeholder: "Ask Manager Ave to start or check on agents...",
  emptyTitle: "What should your agents work on?",
  emptyDescription: "Manager Ave starts sessions and quick tasks across your codebases, then reports back here.",
  loadError: "Manager Ave could not load",
  sendError: "Couldn't send to Manager Ave",
  stopError: "Couldn't stop Manager Ave",
  attachmentsError: "Manager Ave can't read attachments",
  attachmentsHint: "Remove them and send the message as text.",
};

/** A message Ave holds back while a run is in flight: shown in the queue panel, read-only. */
export type AveHeldFollowUp<UserId extends string = string> = { id: string; content: string; userId?: UserId };

/**
 * Splits the messages typed during a run out of Ave's transcript.
 *
 * Ave stores a mid-run message as a transcript row straight away and folds it
 * into the next run (`requestRun`). Left in place it renders under the reply
 * that is still streaming, as if that reply answered it. Sessions keep such
 * messages in the queue panel until their turn starts, so Ave does the same:
 * user rows after the in-flight reply are held back. The next run opens its
 * reply after them, so they rejoin the transcript exactly when Ave reads them.
 * Agent notifications stay in the transcript: they are not the user's to queue.
 */
export function splitAveFollowUps<
  M extends {
    _id: string;
    role: string;
    content: string;
    userId?: string;
    isSystemAlert?: boolean;
    orchestratorNotification?: boolean;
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
      message.orchestratorNotification !== true;
    if (isFollowUp) followUps.push({ id: message._id, content: message.content, userId: message.userId });
    else transcript.push(message);
  });
  return { transcript, followUps };
}

/**
 * Ave replied after the user last had the chat on screen (`readAt`). A run in
 * flight is not unread: the launcher face already shows it working.
 */
export function aveHasUnread(
  thread: { status: "idle" | "running"; readAt?: number } | null | undefined,
  messages: readonly { role: "user" | "assistant"; timestamp: number; finishedAt?: number }[] | undefined,
): boolean {
  if (!thread || thread.status !== "idle") return false;
  const last = messages?.[messages.length - 1];
  if (last?.role !== "assistant") return false;
  return (last.finishedAt ?? last.timestamp) > (thread.readAt ?? 0);
}
