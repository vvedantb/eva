import { type Id, type SandboxOwner } from "@eva/backend";
import { sandboxAutoWakeEligible } from "@eva/shared";
import { Spinner } from "@vvedantb/ui";
import { EntityNumLabel } from "@/lib/components/ui/EntityNumLabel";
import { useTaskChatBinding } from "@/lib/components/tasks/TaskSandboxChatPanel";
import { useTaskDetail } from "@/lib/components/tasks/useTaskDetail";
import { PROJECT_TASK_ROUTING } from "@/lib/components/tasks/useTaskDetailControls";
import { SandboxPaneSlots } from "@/lib/components/sandbox/SandboxPaneSlots";
import { SandboxSurfaceProviders } from "@/lib/components/sandbox/SandboxSurfaceProviders";
import { useSandboxPanes } from "@/lib/components/sandbox/useSandboxPanes";
import { useSandboxRail } from "@/lib/components/sandbox/useSandboxRail";
import type { OwnedSandboxFields } from "@/lib/components/sandbox/useOwnedSession";
import { ReviewChatTargetProvider } from "@/lib/contexts/ReviewChatTargetContext";
import type { ProjectTaskTab } from "./projectSandboxTabs";
import { ProjectTaskFacts } from "./ProjectTaskFacts";
import type { ProjectTaskListRow } from "./useProjectStatus";

const PANE_TAB: Record<ProjectTaskTab, "preview" | "browser" | "review"> = {
  "task-preview": "preview",
  "task-browser": "browser",
  "task-review": "review",
};

/**
 * The selected task tab's panel: a header with its number, title, status and
 * PR line (`ProjectTaskFacts`), then its Preview, Browser and Review panes.
 * Its chat is in the chat column (`ProjectTaskChat`). An archived task is
 * read-only.
 */
export function ProjectTaskPane({
  row,
  tab,
  collapsed,
  onSelectTab,
}: {
  row: ProjectTaskListRow;
  tab: ProjectTaskTab;
  collapsed: boolean;
  onSelectTab: (tab: ProjectTaskTab) => void;
}) {
  const { _id: taskId, prUrl } = row;
  const detail = useTaskDetail(taskId, PROJECT_TASK_ROUTING);

  const {
    task,
    canStartSandbox,
    isSandboxActive,
    isSandboxStarting,
    isSandboxStopping,
    handleStartSandbox,
    hasActiveRun,
    taskSession,
  } = detail;
  const { sandbox } = taskSession;

  return (
    <div className="flex h-full min-h-0 flex-col overflow-hidden">
      <div className="flex shrink-0 items-center gap-2 px-3 py-1.5">
        <div className="min-w-0 flex-1">
          <div className="flex min-w-0 items-center gap-2">
            <EntityNumLabel numId={row.numId} className="text-xs" />
            <span className="min-w-0 flex-1 truncate text-sm font-medium">
              {row.title}
            </span>
          </div>
          <ProjectTaskFacts task={row} />
        </div>
      </div>
      {detail.isLoading ? (
        <div className="flex flex-1 items-center justify-center">
          <Spinner size="sm" />
        </div>
      ) : (
        <SandboxSurfaceProviders
          onOpenDiffsTab={() => onSelectTab("task-review")}
        >
          <div className="min-h-0 flex-1 overflow-hidden">
            {sandbox.owner && task?.repoId ? (
              <ProjectTaskSandboxPanes
                taskId={taskId}
                owner={sandbox.owner}
                sandbox={sandbox}
                repoId={task.repoId}
                isActive={isSandboxActive}
                paneTab={PANE_TAB[tab]}
                prUrl={prUrl}
                onStartSandbox={
                  canStartSandbox && !isSandboxStopping
                    ? handleStartSandbox
                    : undefined
                }
                isSandboxStarting={isSandboxStarting}
                autoWakeEligible={sandboxAutoWakeEligible({
                  status: sandbox.status,
                  sandboxId: sandbox.sandboxId,
                  sandboxError: sandbox.sandboxError,
                  canStart: canStartSandbox,
                  isBusy: hasActiveRun,
                })}
                onScreen={!collapsed}
              />
            ) : null}
          </div>
        </SandboxSurfaceProviders>
      )}
    </div>
  );
}

function ProjectTaskSandboxPanes({
  taskId,
  owner,
  sandbox,
  repoId,
  isActive,
  paneTab,
  prUrl,
  onStartSandbox,
  isSandboxStarting,
  autoWakeEligible,
  onScreen,
}: {
  taskId: Id<"agentTasks">;
  owner: SandboxOwner;
  sandbox: OwnedSandboxFields;
  repoId: Id<"githubRepos">;
  isActive: boolean;
  paneTab: "preview" | "browser" | "review";
  prUrl: string | undefined;
  onStartSandbox: (() => void) | undefined;
  isSandboxStarting: boolean;
  autoWakeEligible: boolean;
  onScreen: boolean;
}) {
  const panes = useSandboxPanes({
    owner,
    storageScope: `task:${taskId}`,
    isActive,
    terminalPanes: sandbox.terminalPanes,
  });
  const chatBinding = useTaskChatBinding(taskId);
  const rail = useSandboxRail({
    owner,
    sandboxId: sandbox.sandboxId,
    isActive,
    repoId,
    devPort: sandbox.devPort,
    devCommand: sandbox.devCommand,
    binding: chatBinding,
    activeTab: paneTab,
    collapsed: !onScreen,
  });

  return (
    <div className="h-full overflow-hidden">
      <ReviewChatTargetProvider value={rail.reviewTarget}>
        <SandboxPaneSlots
          {...rail.paneSlots}
          activeTab={paneTab}
          panes={panes}
          cacheKey={String(taskId)}
          prUrl={prUrl}
          onStartSandbox={onStartSandbox}
          isSandboxStarting={isSandboxStarting}
          autoWakeEligible={autoWakeEligible}
          presenceEnabled={onScreen}
          onScreen={onScreen}
          miniPlayer={undefined}
        />
      </ReviewChatTargetProvider>
    </div>
  );
}
