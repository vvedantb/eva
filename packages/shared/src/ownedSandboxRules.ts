import type { SandboxStatus } from "./sandboxStatus";
import type { TaskStatus } from "./taskMeta";

export const PREVIEW_SANDBOX_ALLOWED_STATUSES: TaskStatus[] = [
  "code_review",
  "business_review",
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
  return (
    !hasActiveRun && (status === "code_review" || status === "business_review")
  );
}

export function taskCanCreatePr({
  latestPrUrl,
  hasRuns,
  hasActiveRun,
}: {
  latestPrUrl: string | undefined;
  hasRuns: boolean;
  hasActiveRun: boolean;
}): boolean {
  return !latestPrUrl && hasRuns && !hasActiveRun;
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

export function taskPrUrl(
  task: { prUrl?: string },
  projectPrUrl: string | undefined,
): string | undefined {
  return task.prUrl ?? projectPrUrl;
}
