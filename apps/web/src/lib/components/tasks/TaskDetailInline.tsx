import { createPortal } from "react-dom";
import { useQuery } from "convex-helpers/react/cache/hooks";
import { api, type Id } from "@eva/backend";
import { Spinner, useRequestConfirm } from "@vvedantb/ui";
import { useTaskDetail } from "./useTaskDetail";
import { TaskDetailsPane } from "./TaskDetailsPane";
import { TaskFooter } from "./_components/TaskFooter";
import { ResolveConfirmDialog } from "@/lib/components/tasks/_components/TaskConfirmDialogs";
import { useTaskAgentActive } from "./taskAgentActivity";
import type { UseTaskDetailRouting } from "./useTaskDetailControls";
import { useHeaderActionsElement } from "@/lib/components/HeaderActionsSlot";
import { EntityNotFound } from "@/lib/components/EntityNotFound";

interface TaskDetailInlineProps {
  taskId: Id<"agentTasks">;
  routing: UseTaskDetailRouting;
}

/**
 * A session's Task surface: its record's prompt, status, properties and
 * activity, with the task actions (Run, schedule, PR) in the page header
 * (`HeaderActionsSlot`).
 */
export function TaskDetailInline({ taskId, routing }: TaskDetailInlineProps) {
  const actionsElement = useHeaderActionsElement();
  const detail = useTaskDetail(taskId, routing);
  const {
    isLoading,
    isNotFound,
    task,
    status,
    hasActiveRun,
    hasRuns,
    latestPrUrl,
    deploymentStatus,
    executionError,
    showResolveConfirm,
    setShowResolveConfirm,
    isStarting,
    handleStartExecution,
    handleResolveConflicts,
    canStartSandbox,
    isSandboxActive,
    isSandboxStarting,
    isSandboxStopping,
    handleStartSandbox,
    handleStopSandbox,
    canCreatePr,
    isCreatingPr,
    handleCreatePr,
    taskSession,
  } = detail;
  const chatId = taskSession.owned?.chatId;
  const isAgentActive = useTaskAgentActive(chatId);
  const { request: requestConfirm } = useRequestConfirm();
  const repoTasks = useQuery(
    api.agentTasks.listQuickTaskNav,
    task?.repoId ? { repoId: task.repoId, q: "", withLastRun: false } : "skip",
  );
  const allTags = [
    ...new Set((repoTasks ?? []).flatMap((row) => row.tags ?? [])),
  ].sort();

  if (isLoading) {
    return (
      <div className="flex items-center justify-center h-full">
        <Spinner variant="circle" size="sm" className="size-5" />
      </div>
    );
  }

  if (isNotFound || !task) {
    return <EntityNotFound entityLabel="task" />;
  }

  const headerActions = actionsElement
    ? createPortal(
        <TaskFooter
          variant="header"
          taskId={taskId}
          task={task}
          chatId={chatId}
          isAgentActive={isAgentActive}
          status={status}
          hasActiveRun={hasActiveRun}
          hasRuns={hasRuns}
          latestPrUrl={latestPrUrl}
          deploymentStatus={deploymentStatus}
          executionError={executionError}
          isStarting={isStarting}
          canStartSandbox={canStartSandbox}
          isSandboxActive={isSandboxActive}
          isSandboxStarting={isSandboxStarting}
          isSandboxStopping={isSandboxStopping}
          sandbox={taskSession.sandbox}
          canCreatePr={canCreatePr}
          isCreatingPr={isCreatingPr}
          onCreatePr={handleCreatePr}
          onStartSandbox={handleStartSandbox}
          onStopSandbox={handleStopSandbox}
          onStartExecution={handleStartExecution}
          onResolveConfirm={() =>
            requestConfirm(
              () => setShowResolveConfirm(true),
              handleResolveConflicts,
            )
          }
        />,
        actionsElement,
      )
    : null;

  return (
    <>
      {headerActions}
      <div className="flex min-h-0 flex-1 flex-col overflow-hidden">
        <TaskDetailsPane
          taskId={taskId}
          task={task}
          detail={detail}
          allTags={allTags}
        />
      </div>
      <ResolveConfirmDialog
        open={showResolveConfirm}
        onOpenChange={setShowResolveConfirm}
        onConfirm={handleResolveConflicts}
        isLoading={isStarting}
      />
    </>
  );
}
