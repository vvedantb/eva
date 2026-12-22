import type { ActivityStep } from "@vvedantb/ui";
import { parseActivitySteps } from "@eva/shared/parseActivitySteps";

export type AveLogoState =
  | "idle"
  | "thinking"
  | "searching"
  | "tools"
  | "waiting"
  | "done"
  | "error";

export const AVE_STATE_LABEL: Record<AveLogoState, string | null> = {
  idle: null,
  thinking: "Manager Ave is thinking",
  searching: "Manager Ave is searching",
  tools: "Manager Ave is using tools",
  waiting: "Manager Ave is waiting for you",
  done: "Manager Ave finished",
  error: "Manager Ave hit an error",
};

const SEARCH_STEPS = new Set<ActivityStep["type"]>([
  "web_search",
  "web_fetch",
  "search_code",
  "search_files",
]);

const TOOL_STEPS = new Set<ActivityStep["type"]>([
  "read",
  "edit",
  "write",
  "bash",
  "notebook",
  "subtask",
  "todos",
  "tool",
]);

export function aveLogoState({
  threadStatus,
  currentActivity,
  waitingCount,
  justFinished,
  lastRunErrored,
}: {
  threadStatus: "idle" | "running" | undefined;
  currentActivity: string | undefined;
  waitingCount: number | undefined;
  justFinished: boolean;
  lastRunErrored: boolean;
}): AveLogoState {
  if (justFinished) return lastRunErrored ? "error" : "done";
  const active = (parseActivitySteps(currentActivity) ?? []).filter(
    (step) => step.status === "active",
  );
  const hasOpenQuestion = active.some((step) => step.type === "question");
  if (hasOpenQuestion || (waitingCount ?? 0) > 0) return "waiting";
  if (threadStatus !== "running") return "idle";
  if (active.some((step) => TOOL_STEPS.has(step.type))) return "tools";
  if (active.some((step) => SEARCH_STEPS.has(step.type))) return "searching";
  return "thinking";
}
