import type { Doc, Id } from "@eva/backend";
import { useOwnedSession } from "@/lib/components/sandbox/useOwnedSession";

export function useTaskSession(
  taskId: Id<"agentTasks">,
  task: Doc<"agentTasks"> | null | undefined,
) {
  return {
    ...useOwnedSession({ kind: "task", taskId }),
    isQuickTask: task != null && task.projectId === undefined,
  };
}

export type TaskSession = ReturnType<typeof useTaskSession>;
