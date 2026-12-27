import type { SandboxStatus } from "./sandboxStatus";
import type { TaskStatus } from "./taskMeta";

export const PREVIEW_SANDBOX_ALLOWED_STATUSES: TaskStatus[] = [
  "in_progress",
  "done",
];

export function taskCanStartSandbox(
  status: TaskStatus | undefined,
  hasRuns: boolean,
): boolean {
  return (
    status !== undefined &&
    (PREVIEW_SANDBOX_ALLOWED_STATUSES.includes(status) ||
      (status === "todo" && hasRuns))
  );
}

export function taskCanResolveConflicts(
  status: TaskStatus | undefined,
  hasActiveRun: boolean,
): boolean {
  return !hasActiveRun && status === "in_progress";
}

export function taskCanCreatePr({
  latestPrUrl,
  hasRuns,
  hasActiveRun,
  controlsComputer,
}: {
  latestPrUrl: string | undefined;
  hasRuns: boolean;
  hasActiveRun: boolean;
  controlsComputer: boolean | undefined;
}): boolean {
  return !latestPrUrl && hasRuns && !hasActiveRun && controlsComputer !== true;
}

export function sandboxAutoWakeEligible({
  status,
  sandboxId,
  sandboxError,
  canStart,
  isBusy,
}: {
  status: SandboxStatus | undefined;
  sandboxId: string | undefined;
  sandboxError: string | undefined;
  canStart: boolean;
  isBusy: boolean | undefined;
}): boolean {
  return (
    status === "closed" &&
    sandboxId !== undefined &&
    (sandboxError ?? "") === "" &&
    canStart &&
    isBusy === false
  );
}
