import { useMutation } from "convex/react";
import { api } from "@eva/backend";
import type { Id } from "@eva/backend";
import { taskCanStartSandbox } from "@eva/shared";
import type { FunctionReturnType } from "convex/server";
import { useState } from "react";
import { useSandboxControls } from "@/lib/components/sandbox/useSandboxLifecycle";
import type { TaskSession } from "./useTaskSession";

type TaskDetailTask = FunctionReturnType<typeof api.sessions.getWork> | undefined;

export function useTaskExecutionControls(taskId: Id<"sessions">) {
  const startExecution = useMutation(api.sessions.startExecution);

  const [isStarting, setIsStarting] = useState(false);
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

  return { executionError, isStarting, handleStartExecution };
}

export function useTaskSandboxControls({
  taskId,
  task,
  taskSession,
  hasRuns,
}: {
  taskId: Id<"sessions">;
  task: TaskDetailTask;
  taskSession: TaskSession;
  hasRuns: boolean;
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
