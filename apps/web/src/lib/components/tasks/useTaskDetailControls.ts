import { convexErrorMessage } from "@vvedantb/ui";
import { useAction, useMutation } from "convex/react";
import { api } from "@eva/backend";
import type { Id } from "@eva/backend";
import { taskCanStartSandbox, type TaskStatus } from "@eva/shared";
import type { FunctionReturnType } from "convex/server";
import { useState } from "react";
import { useSandboxControls } from "@/lib/components/sandbox/useSandboxLifecycle";
import type { TaskSession } from "./useTaskSession";
import type { OwnedSandboxFields } from "@/lib/components/sandbox/useOwnedSession";

export type UseTaskDetailRouting =
  | { mode: "session-task"; onOpenSandbox: () => void }
  | { mode: "project-task" };

export const PROJECT_TASK_ROUTING: UseTaskDetailRouting = {
  mode: "project-task",
};

type TaskDetailTask = FunctionReturnType<typeof api.sessions.getWork> | undefined;

export function useTaskExecutionControls(taskId: Id<"sessions">) {
  const startExecution = useMutation(api.sessions.startExecution);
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
      await createTaskPrAction({ sessionId: taskId });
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

export function canViewTaskSandbox(
  status: TaskStatus | undefined,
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

export function useTaskSandboxControls({
  taskId,
  task,
  taskSession,
  hasRuns,
  routing,
}: {
  taskId: Id<"sessions">;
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
    stop: () => stopWorkSandbox({ target: { sessionId: taskId } }),
    onStarted: () => {
      if (routing?.mode === "session-task") routing.onOpenSandbox();
    },
  });

  return {
    canStartSandbox: taskCanStartSandbox(task?.workStatus, hasRuns),
    isSandboxActive: controls.isSandboxActive,
    isSandboxStarting: controls.isSandboxStarting,
    sandboxStartupActivity: controls.sandboxStartupActivity,
    isSandboxStopping: controls.isSandboxStopping,
    handleStartSandbox: controls.handleStartSandbox,
    handleStopSandbox: controls.handleStopSandbox,
  };
}
