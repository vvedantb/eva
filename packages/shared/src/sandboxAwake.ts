import type { api } from "@eva/backend";
import type { FunctionReturnType } from "convex/server";
import dayjs from "dayjs";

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

/** Settings → Sandbox status: who last kept a sandbox awake, how and when. */
export function keptAwakeLine(sandbox: AwakeSandbox): string {
  const by = sandbox.lastUserName ? ` by ${sandbox.lastUserName}` : "";
  const via = sandbox.lastUserActivitySource ? ` via ${SOURCE_LABELS[sandbox.lastUserActivitySource]}` : "";
  return `Kept awake${by}${via} at ${formatClock(sandbox.lastUserActivityAt)}`;
}

/** Settings → Sandbox status: when an awake sandbox will turn off. */
export function turnOffLabel(sandbox: AwakeSandbox, mode: AwakeSandboxes["mode"]): string {
  if (mode === "off") return "Idle pause off";
  if (sandbox.busy) return "On while the agent works";
  if (sandbox.viewerName) return `On while ${sandbox.viewerName} views it`;
  return dayjs(sandbox.idleDeadline).isAfter(dayjs())
    ? `Pauses at ${formatClock(sandbox.idleDeadline)}`
    : "Pauses within 5 min";
}

/** Settings → Sandbox status: the section title, with the count. */
export function awakeSandboxesTitle(count: number): string {
  return `Awake sandboxes (${count})`;
}
