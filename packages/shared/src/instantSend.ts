export type ChatOwnerKind = "standalone" | "computer" | "session" | "task" | "project" | "ave";

export function sendsInstantly(ownerKind: ChatOwnerKind): boolean {
  return ownerKind === "project" || ownerKind === "ave";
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
