import { Activity, type ReactNode } from "react";
import { projectPreviewCanStart } from "@eva/shared/projectPreview";
import type { Id, SandboxOwner } from "@eva/backend";
import { projectEvaPath, sandboxAutoWakeEligible } from "@eva/shared";
import { ProjectSandboxPanel } from "@/lib/components/projects/ProjectSandboxPanel";
import { ProjectSandboxChatPanel } from "@/lib/components/projects/ProjectSandboxChatPanel";
import { ResizablePanelLayout } from "@/lib/components/ResizablePanelLayout";
import { SandboxSurfaceProviders } from "@/lib/components/sandbox/SandboxSurfaceProviders";
import { ProjectDetailsPane } from "@/lib/components/projects/ProjectDetailsPane";
import { ProjectStarterPanel } from "@/lib/components/projects/ProjectStarterPanel";
import { ProjectTaskChat } from "@/lib/components/projects/ProjectTaskChat";
import {
  PROJECT_PREVIEW_PANEL_TAB,
  type ProjectSandboxTab,
} from "@/lib/components/projects/projectSandboxTabs";
import {
  useProjectChatTaskLinks,
  type ProjectTaskTabRows,
  type ProjectTaskTabs,
} from "@/lib/components/projects/useProjectTaskTabs";
import { ChatTaskLinkProvider } from "@/lib/components/chat/ChatTaskLinkContext";
import { entityPathSegment } from "@/lib/numId";
import { EntityNotFound } from "@/lib/components/EntityNotFound";
import {
  SandboxWorkspace,
  type TerminalPanelApi,
} from "@/lib/components/sandbox/SandboxWorkspace";
import type { SandboxPanesApi } from "@/lib/components/sandbox/useSandboxPanes";
import type {
  ProjectDetailProject,
  ProjectSandboxState,
} from "./projectDetailHelpers";

interface SandboxPanelContext {
  rightPanelCollapsed: boolean;
  onToggleRightPanel: () => void;
}

interface ProjectDetailSandboxContentProps {
  projectId: Id<"projects">;
  projectNumId?: number;
  project: ProjectDetailProject;
  repoId: Id<"githubRepos">;
  basePath: string;
  sandboxTab: ProjectSandboxTab;
  sandbox: ProjectSandboxState;
  chatTurnOpen: boolean | undefined;
  sandboxRailWidthPx: number;
  expandRightSignal: number;
  taskTabs: ProjectTaskTabs;
  taskTabRows: ProjectTaskTabRows;
  header: ReactNode;
  chatTabs: ReactNode;
  openFile: (path: string) => void;
  openDiffs: (repoRelativePath?: string) => void;
  openDocument: (docId: string) => void;
}

export function ProjectDetailSandboxContent({
  projectId,
  projectNumId,
  project,
  repoId,
  basePath,
  sandboxTab,
  sandbox,
  chatTurnOpen,
  sandboxRailWidthPx,
  expandRightSignal,
  taskTabs,
  taskTabRows,
  header,
  chatTabs,
  openFile,
  openDiffs,
  openDocument,
}: ProjectDetailSandboxContentProps) {
  const {
    isSandboxActive,
    isSandboxStarting,
    isSandboxStopping,
    sandboxStartupActivity,
    sandboxId: projectSandboxId,
    handleStartSandbox,
    handleSandboxToggle,
  } = sandbox;
  const isArchived = project.archivedAt !== undefined;
  const projectPathSegment = entityPathSegment({ numId: projectNumId });
  const { rows, selectedRow, selectedLoading } = taskTabRows;
  const onEva = taskTabs.selected === null;
  const taskNotFound =
    !onEva && selectedRow === undefined && !selectedLoading;
  const chatTaskLinks = useProjectChatTaskLinks(
    projectId,
    projectPathSegment ? `${basePath}/projects/${projectPathSegment}` : null,
    repoId,
    taskTabs,
  );

  const openTaskIds = new Set(rows.map(({ row }) => row._id));
  const details = (
    <ChatTaskLinkProvider value={chatTaskLinks}>
      <ProjectDetailsPane
        projectId={projectId}
        repoId={repoId}
        title={project.title}
        description={project.description}
        readOnly={isArchived}
        onOpenTask={taskTabs.openKeepingPanelTab}
        documentsHref={
          projectPathSegment
            ? projectEvaPath(basePath, projectPathSegment, "documents")
            : undefined
        }
      />
    </ChatTaskLinkProvider>
  );

  const projectSandboxPanel = (
    panes: SandboxPanesApi,
    owner: SandboxOwner,
    terminalPanel: TerminalPanelApi,
    collapsed: boolean,
    onToggle: () => void,
  ) => (
    <ProjectSandboxPanel
      projectId={projectId}
      projectSession={sandbox.projectSession}
      projectNumId={projectNumId}
      title={project.title}
      details={details}
      sandboxId={projectSandboxId}
      isActive={isSandboxActive}
      repoId={repoId}
      prUrl={project.prUrl}
      devPort={sandbox.sandbox.devPort}
      devCommand={sandbox.sandbox.devCommand}
      owner={owner}
      panes={panes}
      terminalPanel={terminalPanel}
      sandboxTab={sandboxTab}
      onStartSandbox={
        isSandboxStopping || isArchived ? undefined : handleStartSandbox
      }
      isSandboxStarting={isSandboxStarting}
      autoWakeEligible={sandboxAutoWakeEligible({
        status: sandbox.sandbox.status,
        sandboxId: projectSandboxId,
        sandboxError: sandbox.sandbox.sandboxError,
        canStart: !isArchived,
        isBusy: chatTurnOpen,
      })}
      previewCanStart={projectPreviewCanStart(project)}
      collapsed={collapsed}
      onToggle={onToggle}
      selectedTask={selectedRow}
      selectedTaskLoading={selectedLoading}
      openTaskIds={openTaskIds}
      onOpenTask={taskTabs.openKeepingPanelTab}
      onSelectTab={taskTabs.showPanelTab}
      onOpenTaskFile={taskTabs.openFile}
    />
  );

  const evaChat = (
    <ProjectSandboxChatPanel
      headerLeft={chatTabs}
      projectId={projectId}
      projectSession={sandbox.projectSession}
      isSandboxActive={isSandboxActive}
      isSandboxToggling={isSandboxStarting || isSandboxStopping}
      isSandboxStopping={isSandboxStopping}
      sandboxStartupActivity={sandboxStartupActivity}
      onOpenFile={openFile}
      onViewDiff={openDiffs}
      onOpenDocument={openDocument}
      onThreadOpen={taskTabs.openThread}
      isArchived={isArchived}
      onSandboxToggle={handleSandboxToggle}
    />
  );

  const chatColumn = () => (
    <div className="flex h-full min-h-0 flex-col">
      {header}
      {!onEva && selectedRow === undefined ? chatTabs : null}
      {taskNotFound ? (
        <EntityNotFound
          entityLabel="task"
          backTo={
            projectPathSegment
              ? projectEvaPath(basePath, projectPathSegment, "tasks")
              : undefined
          }
          backLabel="Back to tasks"
        />
      ) : null}
      <Activity mode={onEva ? "visible" : "hidden"}>
        <div className="flex min-h-0 flex-1 flex-col">
          <ChatTaskLinkProvider value={chatTaskLinks}>
            {evaChat}
          </ChatTaskLinkProvider>
        </div>
      </Activity>
      {rows.map(({ row }) => (
        <Activity
          key={row._id}
          mode={row._id === selectedRow?._id ? "visible" : "hidden"}
        >
          <div className="flex min-h-0 flex-1 flex-col">
            <ProjectTaskChat
              taskId={row._id}
              onShowReview={() => taskTabs.showTab("task-review")}
              onOpenFile={taskTabs.openFile}
              onThreadOpen={taskTabs.openThread}
              onShowPreview={(taken) => {
                if (taken) taskTabs.revealPanel();
                else taskTabs.showTab("task-preview");
              }}
              headerLeft={chatTabs}
            />
          </div>
        </Activity>
      ))}
    </div>
  );

  const layout = (rightPanel: (ctx: SandboxPanelContext) => ReactNode) => (
    <ResizablePanelLayout
      key={projectId}
      storageKey="project-sandbox-panel"
      chatPane="left"
      collapsedStorageKey={`project-sandbox-panel:${projectId}`}
      leftDefaultSize="40%"
      leftMinWidthPx={350}
      rightMinWidthPx={300}
      rightCollapsedSizePx={sandboxRailWidthPx}
      seamlessSeparator
      defaultRightCollapsed={false}
      expandRightSignal={expandRightSignal}
      mobilePaneLabels={{ left: "Chat", right: "Sandbox" }}
      leftPanel={chatColumn}
      rightPanel={rightPanel}
    />
  );

  const { owner } = sandbox.sandbox;
  return (
    <SandboxSurfaceProviders
      onOpenFile={openFile}
      onOpenDiffsTab={() => openDiffs()}
      onShowPreview={(taken) => {
        if (taken) taskTabs.revealPanel();
        else taskTabs.showTab(PROJECT_PREVIEW_PANEL_TAB);
      }}
    >
      {owner ? (
        <SandboxWorkspace
          owner={owner}
          storageScope={`project:${projectId}`}
          sandboxId={projectSandboxId}
          isActive={isSandboxActive}
          terminalPanes={sandbox.sandbox.terminalPanes}
        >
          {(panes, workspaceOwner, terminalPanel) =>
            layout(({ rightPanelCollapsed, onToggleRightPanel }) =>
              projectSandboxPanel(
                panes,
                workspaceOwner,
                terminalPanel,
                rightPanelCollapsed,
                onToggleRightPanel,
              ),
            )
          }
        </SandboxWorkspace>
      ) : (
        layout(({ rightPanelCollapsed, onToggleRightPanel }) => (
          <ProjectStarterPanel
            projectId={projectId}
            repoId={repoId}
            details={details}
            taskSelected={!onEva}
            sandboxTab={sandboxTab}
            collapsed={rightPanelCollapsed}
            onToggle={onToggleRightPanel}
            openTaskIds={openTaskIds}
            onOpenTask={taskTabs.openKeepingPanelTab}
            onSelectTab={taskTabs.showPanelTab}
          />
        ))
      )}
    </SandboxSurfaceProviders>
  );
}
