/** The owner of a chat, as the apps and the server name it. */
export type ChatOwnerKind = "standalone" | "session" | "task" | "project";

/**
 * Whether a person's mid-turn send in this owner's chat skips the queue. In a
 * project's coordinator chat it shows at once as a sent bubble and reaches the
 * agent by itself (no queue panel, no Steer button). The server applies it
 * (`_chat/instantSend.ts`); the web paints the bubble before the round-trip.
 * Messages from tasks or the system keep the plain queue.
 */
export function sendsInstantly(ownerKind: ChatOwnerKind): boolean {
  return ownerKind === "project";
}

/**
 * Whether the composer shows its running border beam: only while a turn runs,
 * and never in a coordinator chat, where sends show at once. The phone composer
 * has no beam today.
 */
export function composerBeamActive(
  executing: boolean,
  instantSend: boolean,
): boolean {
  return executing && !instantSend;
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
