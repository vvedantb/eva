import type { api } from "@eva/backend";
import type { FunctionReturnType } from "convex/server";
import dayjs from "dayjs";
import { ownerLabel } from "./chatSourceLabel";

export type AwakeSandboxes = FunctionReturnType<typeof api.sandboxIdlePause.listAwakeSandboxes>;
export type AwakeSandbox = AwakeSandboxes["sandboxes"][number];

const SOURCE_LABELS: Record<NonNullable<AwakeSandbox["lastUserActivitySource"]>, string> = {
  chat: "chat",
  start: "a sandbox start",
  viewing: "an open sandbox tab",
  "preview-tab": "the Preview tab",
  "preview-page": "the preview page",
  terminal: "the terminal",
  files: "the file browser",
  services: "a service start or stop",
};

function formatClock(at: number): string {
  const time = dayjs(at);
  return time.isSame(dayjs(), "day") ? time.format("HH:mm") : time.format("D MMM HH:mm");
}

/** The app, the kind of chat and, for a person's own computer, its name. */
export function sandboxPlaceLine({ repoLabel, kind, computerName }: AwakeSandbox): string {
  return [repoLabel, ownerLabel(kind), ...(computerName ? [computerName] : [])].join(" · ");
}

export function keptAwakeLine(sandbox: AwakeSandbox): string {
  const by = sandbox.lastUserName ? ` by ${sandbox.lastUserName}` : "";
  const via = sandbox.lastUserActivitySource ? ` via ${SOURCE_LABELS[sandbox.lastUserActivitySource]}` : "";
  return `Kept awake${by}${via} at ${formatClock(sandbox.lastUserActivityAt)}`;
}

export function turnOffLabel(sandbox: AwakeSandbox, mode: AwakeSandboxes["mode"]): string {
  if (mode === "off") return "Idle pause off";
  if (sandbox.busy) return "On while the agent works";
  if (sandbox.viewerName) return `On while ${sandbox.viewerName} views it`;
  return dayjs(sandbox.idleDeadline).isAfter(dayjs())
    ? `Pauses at ${formatClock(sandbox.idleDeadline)}`
    : "Pauses within 5 min";
}

export function awakeSandboxesTitle(count: number): string {
  return `Awake sandboxes (${count})`;
}
