import { type Id, type SandboxOwner } from "@eva/backend";
import { sandboxAutoWakeEligible } from "@eva/shared";
import { Spinner } from "@vvedantb/ui";
import { EntityNumLabel } from "@/lib/components/ui/EntityNumLabel";
import { useTaskChatBinding } from "@/lib/components/tasks/TaskSandboxChatPanel";
import { useTaskDetail } from "@/lib/components/tasks/useTaskDetail";
import { PROJECT_TASK_ROUTING } from "@/lib/components/tasks/useTaskDetailControls";
import { SandboxPaneSlots } from "@/lib/components/sandbox/SandboxPaneSlots";
import { SandboxRailPanes } from "@/lib/components/sandbox/SandboxRailPanes";
import { LazyFilesPanel } from "@/lib/components/sandbox/lazySandboxPanes";
import { useSandboxFileList } from "@/lib/components/sandbox/useSandboxFileList";
import { SandboxSurfaceProviders } from "@/lib/components/sandbox/SandboxSurfaceProviders";
import { useSandboxPanes } from "@/lib/components/sandbox/useSandboxPanes";
import { useSandboxRail } from "@/lib/components/sandbox/useSandboxRail";
import type { OwnedSandboxFields } from "@/lib/components/sandbox/useOwnedSession";
import { ReviewChatTargetProvider } from "@/lib/contexts/ReviewChatTargetContext";
import type { ProjectTaskTab } from "./projectSandboxTabs";
import { ProjectTaskFacts } from "./ProjectTaskFacts";
import type { ProjectTaskListRow } from "./useProjectStatus";

type TaskPaneTab = "preview" | "browser" | "review" | "files" | "agents";

type PaneTaskTab = Exclude<ProjectTaskTab, "task-replies">;

const PANE_TAB: Record<PaneTaskTab, TaskPaneTab> = {
  "task-preview": "preview",
  "task-browser": "browser",
  "task-review": "review",
  "task-files": "files",
  "task-agents": "agents",
};

/**
 * The selected task tab's panel: a header with its number, title, status and
 * PR line (`ProjectTaskFacts`), then its Preview, Browser, Review, Files and
 * Agents panes (`SandboxPaneSlots` and `SandboxRailPanes`, as a quick task's
 * panel).
 * Its chat is in the chat column (`ProjectTaskChat`). An archived task is
 * read-only.
 */
export function ProjectTaskPane({
  row,
  tab,
  collapsed,
  onSelectTab,
  onOpenFile,
}: {
  row: ProjectTaskListRow;
  tab: PaneTaskTab;
  collapsed: boolean;
  onSelectTab: (tab: ProjectTaskTab) => void;
  onOpenFile: (path: string) => void;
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
    isArchived,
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
          onOpenFile={onOpenFile}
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
                isArchived={isArchived}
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
  isArchived,
}: {
  taskId: Id<"agentTasks">;
  owner: SandboxOwner;
  sandbox: OwnedSandboxFields;
  repoId: Id<"githubRepos">;
  isActive: boolean;
  paneTab: TaskPaneTab;
  prUrl: string | undefined;
  onStartSandbox: (() => void) | undefined;
  isSandboxStarting: boolean;
  autoWakeEligible: boolean;
  onScreen: boolean;
  isArchived: boolean;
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
  const fileList = useSandboxFileList({
    sandboxId: sandbox.sandboxId,
    repoId,
    isActive,
  });

  return (
    <div className="h-full overflow-hidden">
      <SandboxRailPanes
        activeTab={paneTab}
        artifactSource={{ kind: "task", taskId }}
        files={
          <LazyFilesPanel
            sandboxId={sandbox.sandboxId}
            repoId={repoId}
            isActive={isActive}
            fileList={fileList}
            wake={{ onStartSandbox, isSandboxStarting }}
          />
        }
        agents={{
          entity: chatBinding.entity,
          list: rail.roster.agents,
          isReadOnly: isArchived,
        }}
      />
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
