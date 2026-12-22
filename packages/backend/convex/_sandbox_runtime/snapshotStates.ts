export type SnapshotState = "ready" | "pending" | "error";

export function isTerminalSnapshotState(state: SnapshotState): boolean {
  return state !== "pending";
}
