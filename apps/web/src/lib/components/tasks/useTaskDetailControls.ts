import { convexErrorMessage } from "@vvedantb/ui";
import { useAction, useMutation } from "convex/react";
import { api } from "@eva/backend";
import type { Doc, Id } from "@eva/backend";
import { taskCanStartSandbox } from "@eva/shared";
import type { FunctionReturnType } from "convex/server";
import { useState } from "react";
import { useSandboxControls } from "@/lib/components/sandbox/useSandboxLifecycle";
import type { TaskSession } from "./useTaskSession";
import type { OwnedSandboxFields } from "@/lib/components/sandbox/useOwnedSession";

/**
 * `session-task`: a session's Task surface; starting its sandbox opens the
 * Sandbox surface. `project-task`: a project task opened from its
 * coordinator's Tasks tab, which shows only its chat and sandbox.
 */
export type UseTaskDetailRouting =
  | { mode: "session-task"; onOpenSandbox: () => void }
  | { mode: "project-task" };

/** A project task's own chat and sandbox, as on its full page. */
export const PROJECT_TASK_ROUTING: UseTaskDetailRouting = {
  mode: "project-task",
};

type TaskDetailTask = FunctionReturnType<typeof api.agentTasks.get> | undefined;

/** Agent run start / resolve-conflicts and PR creation. */
export function useTaskExecutionControls(taskId: Id<"agentTasks">) {
  const startExecution = useMutation(api.agentTasks.startExecution);
  const createTaskPrAction = useAction(api.taskWorkflowActions.createTaskPr);

  const [isCreatingPr, setIsCreatingPr] = useState(false);
  const [isStarting, setIsStarting] = useState(false);
  const [showResolveConfirm, setShowResolveConfirm] = useState(false);
  const [executionError, setExecutionError] = useState<string | null>(null);

  const handleStartExecution = async () => {
    setIsStarting(true);
    try {
      await startExecution({ id: taskId });
    } catch (err) {
      const message =
        err instanceof Error ? err.message : "Failed to start execution";
      setExecutionError(message);
    }
    setIsStarting(false);
  };

  const handleResolveConflicts = async () => {
    setIsStarting(true);
    try {
      await startExecution({ id: taskId, mode: "resolve_conflicts" });
    } catch (err) {
      const message =
        err instanceof Error ? err.message : "Failed to start execution";
      setExecutionError(message);
    }
    setIsStarting(false);
  };

  const handleCreatePr = async () => {
    setIsCreatingPr(true);
    try {
      await createTaskPrAction({ taskId });
    } catch (err) {
      setExecutionError(convexErrorMessage(err, "Failed to create PR"));
    }
    setIsCreatingPr(false);
  };

  return {
    executionError,
    setExecutionError,
    showResolveConfirm,
    setShowResolveConfirm,
    isStarting,
    isCreatingPr,
    handleStartExecution,
    handleResolveConflicts,
    handleCreatePr,
  };
}

/**
 * The task's sandbox can be shown: it may start one, or one exists or is
 * live.
 */
export function canViewTaskSandbox(
  status: Doc<"agentTasks">["status"] | undefined,
  sandbox: { sandboxId?: string; status?: OwnedSandboxFields["status"] },
  hasRuns: boolean,
): boolean {
  return (
    taskCanStartSandbox(status, hasRuns) ||
    sandbox.sandboxId !== undefined ||
    sandbox.status === "active" ||
    sandbox.status === "starting" ||
    sandbox.status === "stopping"
  );
}

/**
 * Review sandbox lifecycle and startup / dev-server commands.
 * A task's sandbox is its session's: a quick task's own, a project task's
 * project's (`useTaskSession`).
 */
export function useTaskSandboxControls({
  taskId,
  task,
  taskSession,
  hasRuns,
  routing,
}: {
  taskId: Id<"agentTasks">;
  task: TaskDetailTask;
  taskSession: TaskSession;
  hasRuns: boolean;
  routing: UseTaskDetailRouting | undefined;
}) {
  const startSessionSandbox = useMutation(api.sessions.startSandbox);
  const stopWorkSandbox = useMutation(api.sessions.stopWorkSandbox);
  const { sandbox } = taskSession;

  const controls = useSandboxControls({
    status: sandbox.status,
    owner: sandbox.owner,
    start: async () => {
      const { sessionId } = await taskSession.ensure();
      return await startSessionSandbox({ sessionId });
    },
    stop: () => stopWorkSandbox({ target: { taskId } }),
    onStarted: () => {
      if (routing?.mode === "session-task") routing.onOpenSandbox();
    },
  });

  return {
    canStartSandbox: taskCanStartSandbox(task?.status, hasRuns),
    isSandboxActive: controls.isSandboxActive,
    isSandboxStarting: controls.isSandboxStarting,
    sandboxStartupActivity: controls.sandboxStartupActivity,
    isSandboxStopping: controls.isSandboxStopping,
    handleStartSandbox: controls.handleStartSandbox,
    handleStopSandbox: controls.handleStopSandbox,
  };
}
