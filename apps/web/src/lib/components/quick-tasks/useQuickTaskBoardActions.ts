import { useState, type MouseEvent } from "react";
import { useQuery } from "convex-helpers/react/cache/hooks";
import { useMutation } from "convex/react";
import { api, type Id } from "@eva/backend";
import type { QuickTaskPageRow as Task } from "@eva/shared/quickTaskColumns";
import { runAllPlan, startAll, type PickableTaskStatus } from "@eva/shared";
import { toast, useRequestConfirm } from "@vvedantb/ui";
import { patchQuickTask } from "@/lib/components/quick-tasks/patchQuickTask";

export function useQuickTaskBoardActions(
  tasks: readonly Task[],
  archived: boolean,
) {
  const currentUserId = useQuery(api.auth.me);
  const updateStatus = useMutation(
    api.sessions.updateStatus,
  ).withOptimisticUpdate((localStore, args) => {
    patchQuickTask(localStore, args.id, {
      workStatus: args.status,
      updatedAt: Date.now(),
    });
  });
  const startExecution = useMutation(api.sessions.startExecution);
  const errorTaskIds = tasks
    .filter((task) => task.hasFailedRun)
    .map((task) => task._id);
  const [isRunningAll, setIsRunningAll] = useState(false);
  const [isConfirmOpen, setIsConfirmOpen] = useState(false);
  const { request: requestConfirm } = useRequestConfirm();

  const { owned: ownedTodoTasks, skippedCount } = runAllPlan(
    tasks,
    currentUserId ?? undefined,
  );

  const changeStatus = async (id: Id<"sessions">, status: PickableTaskStatus) => {
    if (archived) return;
    try {
      await updateStatus({ id, status });
    } catch (err) {
      console.error("Failed to update status:", err);
      toast.error("Could not change the task status.");
    }
  };

  const runAll = async () => {
    if (ownedTodoTasks.length === 0) return;
    setIsRunningAll(true);
    const failedCount = await startAll(ownedTodoTasks, (task) =>
      startExecution({ id: task._id }),
    );
    if (failedCount > 0) {
      console.error(
        `Run All started ${ownedTodoTasks.length - failedCount} of ${ownedTodoTasks.length} tasks`,
      );
      toast.error(
        `Could not start ${failedCount} of ${ownedTodoTasks.length} tasks.`,
      );
    }
    setIsRunningAll(false);
  };

  return {
    currentUserId,
    errorTaskIdSet: new Set<string>(errorTaskIds),
    changeStatus,
    showRunAll: !archived && tasks.some((task) => task.workStatus === "todo"),
    isRunningAll,
    requestRunAll: (event: MouseEvent) =>
      requestConfirm(
        () => setIsConfirmOpen(true),
        () => {
          void runAll();
        },
        event,
      ),
    runAllDialog: {
      isOpen: isConfirmOpen,
      onOpenChange: setIsConfirmOpen,
      ownedCount: ownedTodoTasks.length,
      skippedCount,
      onConfirm: runAll,
      isLoading: isRunningAll,
    },
  };
}
