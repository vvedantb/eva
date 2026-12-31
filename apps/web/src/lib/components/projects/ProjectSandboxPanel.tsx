import type { ReactNode } from "react";
import type { Id, SandboxOwner } from "@eva/backend";
import { IconWorld, solid } from "@vvedantb/ui/icons";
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
import { isCodeOnlyTab } from "@/lib/components/sandbox/codeOnlyTabs";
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
import {
  ROUTINES_RAIL_TAB,
  RoutinesPane,
} from "@/lib/components/routines/RoutinesPane";
import { ProjectPreviewTab } from "./ProjectPreviewTab";
import { PROJECT_PREVIEW_TAB_LABEL } from "@eva/shared/projectPreview";
import { ROUTINES_TAB } from "@eva/shared/projectView";
import {
  isProjectSandboxTab,
  isProjectTaskTab,
  PROJECT_DETAILS_TAB,
  PROJECT_PREVIEW_PANEL_TAB,
  projectEvaPanel,
  projectPanelTabs,
  type ProjectPanelLeadingTab,
  type ProjectSandboxTab,
} from "./projectSandboxTabs";
import {
  useProjectTaskStatus,
  type ProjectTaskListRow,
} from "./useProjectStatus";
import { ProjectTaskPane } from "./ProjectTaskPane";
import { PROJECT_DETAILS_RAIL_TAB, projectTasksRailTab } from "./projectRailTabs";
import { projectTaskRailTab } from "./useProjectTaskTabs";

const IconWorldSolid = solid(IconWorld);

const PREVIEW_TAB: SandboxTabDescriptor = {
  value: PROJECT_PREVIEW_PANEL_TAB,
  label: PROJECT_PREVIEW_TAB_LABEL,
  icon: { Icon: IconWorld, ActiveIcon: IconWorldSolid },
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
  previewCanStart: boolean;
  collapsed?: boolean;
  onToggle?: () => void;
  title: string;
  details: ReactNode;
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
  previewCanStart,
  collapsed = false,
  onToggle,
  title,
  details,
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
  const { active: activeTab, leading } = projectPanelTabs(
    selectedTask
      ? { kind: "loaded", task: selectedTask }
      : selectedTaskLoading
        ? { kind: "loading" }
        : { kind: "none" },
    sandboxTab,
  );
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
  const tasksTab = projectTasksRailTab(needsYouCount);

  const artifactSource = { kind: "project" as const, projectId };
  const { artifactCount } = useSourceArtifacts(artifactSource);
  const { documentCount } = useSourceDocuments(artifactSource);

  const taskFileList = useSandboxFileList({
    sandboxId: selectedTask?.sandboxId,
    repoId: selectedTask?.repoId ?? repoId,
    isActive: selectedTask?.sandboxStatus === "active",
    isOpen: false,
  });

  const leadingTab = (tab: ProjectPanelLeadingTab): SandboxTabDescriptor => {
    if (tab === "tasks") return tasksTab;
    if (tab === PROJECT_DETAILS_TAB) return PROJECT_DETAILS_RAIL_TAB;
    if (tab === PROJECT_PREVIEW_PANEL_TAB) return PREVIEW_TAB;
    if (tab === "replies") return REPLIES_TAB;
    return projectTaskRailTab(tab);
  };

  const handleTabChange = (tab: string) => {
    if (isProjectSandboxTab(tab)) onSelectTab(tab);
  };

  const showBrowserTab = (tab: "browser" | "task-browser") => {
    onSelectTab(tab);
    if (collapsed) onToggle?.();
  };

  const enabledTabs = withBrowserTab(panes.enabledTabs).filter(
    (tab) => !isCodeOnlyTab(tab),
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
            leadingTabs={leading.map(leadingTab)}
            trailingTabs={taskSelected ? [] : [ROUTINES_RAIL_TAB]}
            showArtifactsTab={!taskSelected}
            showDocumentsTab={!taskSelected}
            artifactCount={artifactCount}
            documentCount={documentCount}
            agentBrowsingAt={rail.agentBrowsingAt}
            fileList={taskFileList}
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
          <KeepAlivePane
            active={activeTab === PROJECT_DETAILS_TAB}
            className="h-full min-h-0"
          >
            {details}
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
              onShowBrowserTab={() => showBrowserTab("task-browser")}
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
          <RoutinesPane
            owner={{ kind: "project", projectId }}
            active={activeTab === ROUTINES_TAB}
          />
          <SandboxRailPanes
            activeTab={activeTab}
            artifactSource={artifactSource}
            projectDocuments={projectDocuments}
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
              onShowBrowserTab={
                taskSelected ? undefined : () => showBrowserTab("browser")
              }
              miniPlayer={undefined}
            />
          </ReviewChatTargetProvider>
        </div>
      </SandboxPanelFrame>
    </>
  );
}
