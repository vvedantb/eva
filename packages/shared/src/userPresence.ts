export type Presence =
  | { kind: "online" }
  | { kind: "away"; lastSeenAt: number }
  | { kind: "offline" };

export const PRESENCE_ONLINE_MS = 120_000;

export function presenceOf(lastSeenAt: number | null | undefined, now: number): Presence {
  if (!lastSeenAt) return { kind: "offline" };
  if (now - lastSeenAt < PRESENCE_ONLINE_MS) return { kind: "online" };
  return { kind: "away", lastSeenAt };
}

export const PRESENCE_DOT_COLOR: Record<Presence["kind"], string> = {
  online: "#13976A",
  away: "#E8890C",
  offline: "#8E9097",
};
