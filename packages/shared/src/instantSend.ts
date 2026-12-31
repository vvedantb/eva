export type ChatOwnerKind = "standalone" | "computer" | "session" | "task" | "project" | "ave";

function isCoordinatorChat(ownerKind: ChatOwnerKind): boolean {
  return ownerKind === "project" || ownerKind === "ave";
}

/** `messagingChat`: the sender's flag, which brings instant send to every other chat. */
export function sendsInstantly(ownerKind: ChatOwnerKind, messagingChat: boolean): boolean {
  return isCoordinatorChat(ownerKind) || messagingChat;
}

export function canStopTurn(ownerKind: ChatOwnerKind): boolean {
  return !isCoordinatorChat(ownerKind);
}

export function composerBeamActive(
  executing: boolean,
  instantSend: boolean,
): boolean {
  return executing && !instantSend;
}

export const INSTANT_SEND_GROUP_MS = 1500;

export function joinInstantSends(earlier: string, later: string): string {
  return `${earlier}\n\n${later}`;
}
