import type { ReactNode } from "react";
import type { Id } from "@eva/backend";
import { Spinner } from "@vvedantb/ui";
import { TaskSandboxChatPanel } from "@/lib/components/tasks/TaskSandboxChatPanel";
import { useTaskDetail } from "@/lib/components/tasks/useTaskDetail";
import { SandboxSurfaceProviders } from "@/lib/components/sandbox/SandboxSurfaceProviders";
import { PROJECT_TASK_ROUTING } from "@/lib/components/tasks/useTaskDetailControls";

/**
 * An open task tab's own chat, in the project's chat column. An archived
 * task's chat is read-only. A file opens the panel's Files, a reply thread
 * its Replies, a diff its Review (else the task's default panel tab), and a
 * preview comment's page its Preview.
 */
export function ProjectTaskChat({
  taskId,
  onShowReview,
  onOpenFile,
  onThreadOpen,
  onShowPreview,
  headerLeft,
}: {
  taskId: Id<"agentTasks">;
  onShowReview: () => void;
  onOpenFile: (path: string) => void;
  onThreadOpen: (rootId: string) => void;
  onShowPreview: (taken: boolean) => void;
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
    <SandboxSurfaceProviders
      onOpenFile={onOpenFile}
      onOpenDiffsTab={onShowReview}
      onShowPreview={onShowPreview}
    >
      <TaskSandboxChatPanel
        taskId={taskId}
        isSandboxActive={isSandboxActive}
        isSandboxToggling={isSandboxStarting || isSandboxStopping}
        isSandboxStopping={isSandboxStopping}
        sandboxStartupActivity={sandboxStartupActivity}
        onOpenFile={onOpenFile}
        onViewDiff={onShowReview}
        onThreadOpen={onThreadOpen}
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
