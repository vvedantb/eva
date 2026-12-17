import type { Id, SandboxOwner } from "@eva/backend";
import {
  IconCalendarRepeat,
  IconChecklist,
  IconWorld,
  IconWorldFilled,
} from "@tabler/icons-react";
import {
  REPLIES_TAB,
  RepliesPane,
} from "@/lib/components/chat/replies/RepliesPane";
import { TaskRepliesPane } from "@/lib/components/tasks/TaskSandboxChatPanel";
import { projectEvaPath } from "@eva/shared";
import { KeepAlivePane } from "@/lib/components/sandbox/KeepAlivePane";
import type { SandboxTabDescriptor } from "@/routes/_repo/$owner/$repo/sessions/_components/SandboxTabTrigger";
import { useParams } from "@tanstack/react-router";
import { entityPathSegment } from "@/lib/numId";
import { useRepo } from "@/lib/contexts/RepoContext";
import { SandboxTabBar } from "@/routes/_repo/$owner/$repo/sessions/_components/SandboxTabBar";
import { ReviewChatTargetProvider } from "@/lib/contexts/ReviewChatTargetContext";
import { SandboxPaneSlots } from "@/lib/components/sandbox/SandboxPaneSlots";
import { type SandboxPanesApi } from "@/lib/components/sandbox/useSandboxPanes";
import type { TerminalPanelApi } from "@/lib/components/sandbox/SandboxWorkspace";
import { useSandboxFileList } from "@/lib/components/sandbox/useSandboxFileList";
import { useSandboxRail } from "@/lib/components/sandbox/useSandboxRail";
import { withBrowserTab } from "@/lib/components/sandbox/withBrowserTab";
import { SandboxPanelFrame } from "@/lib/components/sandbox/SandboxPanelFrame";
import { SandboxRailPanes } from "@/lib/components/sandbox/SandboxRailPanes";
import { HiddenSandboxTabRedirect } from "@/lib/components/sandbox/HiddenSandboxTabRedirect";
import type { OwnedSession } from "@/lib/components/sandbox/useOwnedSession";
import { useProjectChatBinding } from "./ProjectSandboxChatPanel";
import { useSourceArtifacts } from "@/lib/components/artifacts/useSourceArtifacts";
import { useSourceDocuments } from "@/lib/components/docs/useSourceDocuments";
import { useProjectDocuments } from "./useProjectDocuments";
import { ProjectTasksPanel } from "./ProjectTasksPanel";
import { ProjectRoutinesPanel } from "./ProjectRoutinesPanel";
import { ProjectPreviewTab } from "./ProjectPreviewTab";
import { PROJECT_PREVIEW_TAB_LABEL } from "@eva/shared/projectPreview";
import {
  PROJECT_ROUTINES_TAB,
  PROJECT_ROUTINES_TAB_LABEL,
} from "@eva/shared/projectView";
import {
  isProjectSandboxTab,
  defaultProjectTaskTab,
  isProjectTaskTab,
  PROJECT_PREVIEW_PANEL_TAB,
  projectEvaPanel,
  visibleProjectTaskTabs,
  type ProjectSandboxTab,
} from "./projectSandboxTabs";
import {
  useProjectTaskStatus,
  type ProjectTaskListRow,
} from "./useProjectStatus";
import { ProjectTaskPane } from "./ProjectTaskPane";
import { projectTaskRailTabs } from "./useProjectTaskTabs";

const COORDINATOR_HIDDEN_TABS: ReadonlySet<string> = new Set([
  "preview",
  "browser",
  "review",
  "computer",
  "editor",
  "files",
]);

const PREVIEW_TAB: SandboxTabDescriptor = {
  value: PROJECT_PREVIEW_PANEL_TAB,
  label: PROJECT_PREVIEW_TAB_LABEL,
  icon: { kind: "component", Icon: IconWorld, ActiveIcon: IconWorldFilled },
};

const ROUTINES_TAB: SandboxTabDescriptor = {
  value: PROJECT_ROUTINES_TAB,
  label: PROJECT_ROUTINES_TAB_LABEL,
  icon: { kind: "component", Icon: IconCalendarRepeat },
};

interface ProjectSandboxPanelProps {
  projectId: Id<"projects">;
  projectSession: OwnedSession;
  projectNumId?: number;
  sandboxId: string | undefined;
  isActive: boolean;
  repoId: Id<"githubRepos">;
  prUrl?: string;
  devPort?: number;
  devCommand?: string;
  owner: SandboxOwner;
  panes: SandboxPanesApi;
  terminalPanel: TerminalPanelApi;
  sandboxTab: ProjectSandboxTab;
  onStartSandbox?: () => void;
  isSandboxStarting?: boolean;
  autoWakeEligible?: boolean;
  isArchived: boolean;
  previewCanStart: boolean;
  collapsed?: boolean;
  onToggle?: () => void;
  title: string;
  selectedTask: ProjectTaskListRow | undefined;
  selectedTaskLoading: boolean;
  openTaskIds: ReadonlySet<string>;
  onOpenTask: (taskNumId: number) => void;
  onSelectTab: (tab: ProjectSandboxTab) => void;
  onOpenTaskFile: (path: string) => void;
}

export function ProjectSandboxPanel({
  projectId,
  projectSession,
  projectNumId,
  sandboxId,
  isActive,
  repoId,
  prUrl,
  devPort,
  devCommand,
  owner,
  panes,
  terminalPanel,
  sandboxTab,
  onStartSandbox,
  isSandboxStarting,
  autoWakeEligible,
  isArchived,
  previewCanStart,
  collapsed = false,
  onToggle,
  title,
  selectedTask,
  selectedTaskLoading,
  openTaskIds,
  onOpenTask,
  onSelectTab,
  onOpenTaskFile,
}: ProjectSandboxPanelProps) {
  const { basePath } = useRepo();
  const projectPathSegment = entityPathSegment({ numId: projectNumId });
  const chatBinding = useProjectChatBinding(projectId, projectSession);

  const projectDocuments = useProjectDocuments(projectId, repoId);
  const { status: taskStatus } = useProjectTaskStatus(
    projectId,
    repoId,
  );
  const taskSelected = selectedTask !== undefined || selectedTaskLoading;
  const taskTabs = selectedTask
    ? visibleProjectTaskTabs(selectedTask, sandboxTab)
    : [];
  const activeTab: ProjectSandboxTab = taskSelected
    ? sandboxTab === "tasks" ||
      (isProjectTaskTab(sandboxTab) && taskTabs.includes(sandboxTab))
      ? sandboxTab
      : selectedTask
        ? defaultProjectTaskTab(selectedTask)
        : "tasks"
    : COORDINATOR_HIDDEN_TABS.has(sandboxTab) || isProjectTaskTab(sandboxTab)
      ? "tasks"
      : sandboxTab;
  const rail = useSandboxRail({
    owner,
    sandboxId,
    isActive,
    repoId,
    devPort,
    devCommand,
    binding: chatBinding,
    activeTab,
    collapsed,
  });
  const needsYouCount = taskStatus?.counts.blocked ?? 0;
  const tasksTab: SandboxTabDescriptor = {
    value: "tasks",
    label: "Tasks",
    icon: { kind: "component", Icon: IconChecklist },
    count: needsYouCount > 0 ? needsYouCount : undefined,
    indicatorLabel:
      needsYouCount > 0
        ? `${needsYouCount} ${needsYouCount === 1 ? "task needs" : "tasks need"} you`
        : undefined,
  };

  const artifactSource = { kind: "project" as const, projectId };
  const { artifactCount } = useSourceArtifacts(artifactSource);
  const { documentCount } = useSourceDocuments(artifactSource);
  const { agents, hasAgents, hasRunningAgents } = rail.roster;

  const fileList = useSandboxFileList({ sandboxId, repoId, isActive });

  const handleTabChange = (tab: string) => {
    if (isProjectSandboxTab(tab)) onSelectTab(tab);
  };

  const enabledTabs = withBrowserTab(panes.enabledTabs).filter(
    (tab) => !COORDINATOR_HIDDEN_TABS.has(tab),
  );
  const { owner: ownerParam, repo: repoParam } = useParams({ strict: false });

  return (
    <>
      {projectPathSegment &&
      typeof ownerParam === "string" &&
      typeof repoParam === "string" ? (
        <HiddenSandboxTabRedirect
          activeTab={activeTab}
          to="/$owner/$repo/projects/$numId/eva/$sandboxTab"
          params={{
            owner: ownerParam,
            repo: repoParam,
            numId: projectPathSegment,
          }}
        />
      ) : null}
      <SandboxPanelFrame
        collapsed={collapsed}
        tabBar={
          <SandboxTabBar
            previewTarget={isActive && sandboxId ? { sandboxId, repoId, port: rail.preview.effectivePort } : undefined}
            activeTab={activeTab}
            onTabChange={handleTabChange}
            collapsed={collapsed}
            onToggle={onToggle}
            newPreviewDisabled={panes.newPreviewDisabled}
            enabledTabs={taskSelected ? [] : enabledTabs}
            leadingTabs={
              taskSelected
                ? [tasksTab, ...projectTaskRailTabs(taskTabs)]
                : [tasksTab, PREVIEW_TAB, REPLIES_TAB]
            }
            trailingTabs={taskSelected ? [] : [ROUTINES_TAB]}
            showArtifactsTab={!taskSelected}
            showDocumentsTab={!taskSelected}
            showAgentsTab={!taskSelected && hasAgents}
            hasRunningAgents={hasRunningAgents}
            artifactCount={artifactCount}
            documentCount={documentCount}
            agentBrowsingAt={rail.agentBrowsingAt}
            fileList={fileList}
            consoleDock={panes.consoleDock}
            terminalPanel={terminalPanel}
          />
        }
      >
        <div className="h-full overflow-hidden">
          <KeepAlivePane
            active={activeTab === "tasks"}
            className="flex h-full min-h-0 flex-col overflow-hidden"
          >
            <ProjectTasksPanel
              projectId={projectId}
              repoId={repoId}
              openTaskIds={openTaskIds}
              onOpenTask={onOpenTask}
            />
          </KeepAlivePane>
          {selectedTask && activeTab === "task-replies" ? (
            <TaskRepliesPane key={selectedTask._id} taskId={selectedTask._id} />
          ) : null}
          {selectedTask &&
          isProjectTaskTab(activeTab) &&
          activeTab !== "task-replies" ? (
            <ProjectTaskPane
              key={selectedTask._id}
              row={selectedTask}
              tab={activeTab}
              collapsed={collapsed}
              onSelectTab={onSelectTab}
              onOpenFile={onOpenTaskFile}
            />
          ) : null}
          <KeepAlivePane
            active={activeTab === PROJECT_PREVIEW_PANEL_TAB}
            className="h-full min-h-0 overflow-hidden"
          >
            <ProjectPreviewTab
              projectId={projectId}
              projectSession={projectSession}
              canStart={previewCanStart}
              active={activeTab === PROJECT_PREVIEW_PANEL_TAB && !collapsed}
              miniPlayer={
                projectPathSegment && !collapsed
                  ? {
                      returnTo: projectEvaPath(
                        basePath,
                        projectPathSegment,
                        projectEvaPanel(PROJECT_PREVIEW_PANEL_TAB),
                      ),
                      title,
                    }
                  : undefined
              }
            />
          </KeepAlivePane>
          <RepliesPane
            binding={chatBinding}
            active={activeTab === "replies"}
          />
          <KeepAlivePane
            active={activeTab === PROJECT_ROUTINES_TAB}
            className="flex h-full min-h-0 flex-col overflow-hidden"
          >
            <ProjectRoutinesPanel projectId={projectId} />
          </KeepAlivePane>
          <SandboxRailPanes
            activeTab={activeTab}
            artifactSource={artifactSource}
            projectDocuments={projectDocuments}
            agents={{
              entity: chatBinding.entity,
              list: agents,
              isReadOnly: isArchived,
            }}
          />
          <ReviewChatTargetProvider value={rail.reviewTarget}>
            <SandboxPaneSlots
              {...rail.paneSlots}
              activeTab={activeTab}
              panes={panes}
              cacheKey={String(projectId)}
              prUrl={prUrl}
              onStartSandbox={onStartSandbox}
              isSandboxStarting={isSandboxStarting}
              autoWakeEligible={autoWakeEligible}
              presenceEnabled={!collapsed}
              miniPlayer={undefined}
            />
          </ReviewChatTargetProvider>
        </div>
      </SandboxPanelFrame>
    </>
  );
}
