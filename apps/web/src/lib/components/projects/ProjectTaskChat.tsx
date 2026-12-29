import type { ReactNode } from "react";
import type { Id } from "@eva/backend";
import { Spinner } from "@vvedantb/ui";
import { DeletedChatBar } from "@/lib/components/chat/DeletedChatBar";
import { TaskSandboxChatPanel } from "@/lib/components/tasks/TaskSandboxChatPanel";
import { useTaskDetail } from "@/lib/components/tasks/useTaskDetail";
import { SandboxSurfaceProviders } from "@/lib/components/sandbox/SandboxSurfaceProviders";

export function ProjectTaskChat({
  taskId,
  onShowReview,
  onOpenFile,
  onThreadOpen,
  onShowPreview,
  headerLeft,
}: {
  taskId: Id<"sessions">;
  onShowReview: () => void;
  onOpenFile: (path: string) => void;
  onThreadOpen: (rootId: string) => void;
  onShowPreview: (taken: boolean) => void;
  headerLeft?: ReactNode;
}) {
  const {
    isLoading,
    task,
    isArchived,
    canRestore,
    canStartSandbox,
    isSandboxActive,
    isSandboxStarting,
    isSandboxStopping,
    sandboxStartupActivity,
    handleStartSandbox,
    handleStopSandbox,
  } = useTaskDetail(taskId);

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
        onThreadOpen={onThreadOpen}
        isArchived={isArchived}
        archivedBar={
          task && canRestore ? <DeletedChatBar session={task} /> : undefined
        }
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
