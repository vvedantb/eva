import type { ReactNode } from "react";
import type { Id } from "@eva/backend";
import { Spinner } from "@vvedantb/ui";
import { TaskSandboxChatPanel } from "@/lib/components/tasks/TaskSandboxChatPanel";
import { useTaskDetail } from "@/lib/components/tasks/useTaskDetail";
import { SandboxSurfaceProviders } from "@/lib/components/sandbox/SandboxSurfaceProviders";
import { PROJECT_TASK_ROUTING } from "@/lib/components/tasks/useTaskDetailControls";

/**
 * An open task tab's own chat, in the project's chat column. An archived
 * task's chat is read-only. A diff shows the panel's Review (else the task's
 * default panel tab); the panel has no Files or Agents for a task.
 */
export function ProjectTaskChat({
  taskId,
  onShowReview,
  headerLeft,
}: {
  taskId: Id<"agentTasks">;
  onShowReview: () => void;
  headerLeft?: ReactNode;
}) {
  const {
    isLoading,
    isArchived,
    canStartSandbox,
    isSandboxActive,
    isSandboxStarting,
    isSandboxStopping,
    sandboxStartupActivity,
    handleStartSandbox,
    handleStopSandbox,
  } = useTaskDetail(taskId, PROJECT_TASK_ROUTING);

  if (isLoading) {
    return (
      <>
        {headerLeft}
        <div className="flex min-h-0 flex-1 items-center justify-center">
          <Spinner size="sm" />
        </div>
      </>
    );
  }
  return (
    <SandboxSurfaceProviders onOpenDiffsTab={onShowReview}>
      <TaskSandboxChatPanel
        taskId={taskId}
        isSandboxActive={isSandboxActive}
        isSandboxToggling={isSandboxStarting || isSandboxStopping}
        isSandboxStopping={isSandboxStopping}
        sandboxStartupActivity={sandboxStartupActivity}
        onViewDiff={onShowReview}
        isArchived={isArchived}
        headerLeft={headerLeft}
        onSandboxToggle={
          canStartSandbox || isSandboxActive
            ? (action) => {
                if (action === "start") void handleStartSandbox();
                else void handleStopSandbox();
              }
            : undefined
        }
      />
    </SandboxSurfaceProviders>
  );
}
