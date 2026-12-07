/**
 * Instant send: in a project's coordinator chat, a message a person sends
 * while the coordinator works shows at once as a sent bubble and reaches the
 * agent by itself (no queue panel, no Steer button). The server applies it
 * (`_chat/instantSend.ts`); the web paints the bubble before the round-trip.
 * Messages from tasks or the system keep the plain queue.
 */

/** The owner of a chat, as the apps and the server name it. */
export type ChatOwnerKind = "standalone" | "session" | "task" | "project";

/** Whether a person's mid-turn send in this owner's chat skips the queue. */
export function sendsInstantly(ownerKind: ChatOwnerKind): boolean {
  return ownerKind === "project";
}

/**
 * How long a steer waits for more messages, so several sent close together
 * reach the agent as one steer. Each new message restarts the wait.
 */
export const INSTANT_SEND_GROUP_MS = 1500;

/** One message made of two sends, in the order they were sent. */
export function joinInstantSends(earlier: string, later: string): string {
  return `${earlier}\n\n${later}`;
}
