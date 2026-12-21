import type { Id } from "@eva/backend";
import type { WorkSession } from "@eva/shared";
import { useOwnedSession } from "@/lib/components/sandbox/useOwnedSession";

export function useTaskSession(
  taskId: Id<"sessions">,
  task: WorkSession | null | undefined,
) {
  return {
    ...useOwnedSession({ kind: "work", sessionId: taskId }),
    isQuickTask: task != null && task.projectId === undefined,
  };
}

export type TaskSession = ReturnType<typeof useTaskSession>;
