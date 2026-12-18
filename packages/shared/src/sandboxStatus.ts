import type { Doc } from "@eva/backend";

export type SandboxStatus = Doc<"sessions">["status"];

export type SandboxDisplayStatus = SandboxStatus | "error";

export function sandboxDisplayStatus(session: { status: SandboxStatus; sandboxError?: string }): SandboxDisplayStatus {
  if (session.status === "closed" && (session.sandboxError ?? "") !== "") return "error";
  return session.status;
}

export function projectSandboxDisplayStatus(project: { sandboxStatus?: SandboxStatus }): SandboxDisplayStatus {
  return project.sandboxStatus ?? "closed";
}

export function showsSandboxStatusDot(status: SandboxDisplayStatus, hideSandboxControls: boolean): boolean {
  return !hideSandboxControls || status === "error";
}

export const SLEEP_EVA_LABEL = "Put Eva to sleep";
export const WAKE_EVA_LABEL = "Wake up Eva";
export const WAKE_EVA_RETRY_LABEL = "Try waking Eva again";

export const MID_TURN_SLEEP_HINT = "Eva is working — use Stop Eva in the composer first";
