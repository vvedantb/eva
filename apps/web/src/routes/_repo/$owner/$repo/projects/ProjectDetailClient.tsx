import { useSimpleViewPart } from "@eva/shared/experimentalFlags";
import { useState, useEffect } from "react";
import { useQuery } from "convex-helpers/react/cache/hooks";
import { useChatTurnOpen } from "@/lib/components/chat/useChatTurnOpen";
import { useChatUnread } from "@/lib/components/sandbox/useChatUnread";
import { useMutation } from "convex/react";
import { useNavigate } from "@tanstack/react-router";
import { api } from "@eva/backend";
import { CenteredSpinner } from "@vvedantb/ui";
import { useRepo } from "@/lib/contexts/RepoContext";
import { entityPathSegment } from "@/lib/numId";
import { toInternalRepoHref } from "@/lib/utils/repoUrl";
import type { Id } from "@eva/backend";
import { ChatHeaderRow } from "@/lib/components/ChatPageWrapper";
import { usePageTitleSync } from "@/lib/contexts/PageTitleContext";
import { EntityNotFound } from "@/lib/components/EntityNotFound";
import { useProjectSandbox } from "@/lib/components/projects/useProjectSandbox";
import { useAgentBrowsingAutoSwitch } from "@/lib/components/sandbox/useSandboxLifecycle";
import { useSandboxRailWidthPx } from "@/lib/components/sandbox/useSandboxRailLabels";
import { ProjectBreadcrumb } from "./_components/ProjectBreadcrumb";
import { useEntityDocumentTitle } from "@/lib/hooks/useDocumentTitle";
import type { EntityResolveStatus } from "@/lib/numId";
import type { ProjectSandboxTab } from "@/lib/components/projects/projectSandboxTabs";
import {
  useProjectTaskTabRows,
  useProjectTaskTabs,
  type ProjectView,
} from "@/lib/components/projects/useProjectTaskTabs";
import { ProjectChatTabs } from "@/lib/components/projects/ProjectChatTabs";
import {
  ProjectDetailHeaderActions,
  type ProjectShownChat,
} from "./_components/ProjectDetailHeaderActions";
import { ProjectDetailMainContent } from "./_components/ProjectDetailMainContent";
import { ProjectDetailSandboxContent } from "./_components/ProjectDetailSandboxContent";

export function ProjectDetailClient({
  projectId,
  projectNumId,
  sandboxTab,
  selectedTaskId,
  selectedTaskStatus,
  view,
}: {
  projectId: Id<"projects">;
  projectNumId?: number;
  sandboxTab: ProjectSandboxTab;
  view: ProjectView;
  selectedTaskId?: Id<"agentTasks">;
  selectedTaskStatus?: EntityResolveStatus;
}) {
  const navigate = useNavigate();
  const { basePath, repo } = useRepo();
  const simpleSandboxTabs = useSimpleViewPart("sandboxTabs");
  const sandboxRailWidthPx = useSandboxRailWidthPx();

  const project = useQuery(api.projects.get, { id: projectId });
  useEntityDocumentTitle(project?.title);
  const breadcrumb = project ? (
    <ProjectBreadcrumb projectId={project._id} title={project.title} />
  ) : undefined;
  usePageTitleSync(breadcrumb);

  const sandbox = useProjectSandbox(projectId);
  const { isSandboxActive, sandboxId: projectSandboxId } = sandbox;
  const chatId = sandbox.projectSession.owned?.chatId;
  const chatTurnOpen = useChatTurnOpen(chatId);
  const chatUnread = useChatUnread(chatId);

  const prewarmSessionChatDaemon = useMutation(
    api.sessionWorkflow.prewarmDaemon,
  );
  useEffect(() => {
    if (!isSandboxActive || !projectSandboxId || !chatId) return;
    void prewarmSessionChatDaemon({ chatId });
  }, [chatId, isSandboxActive, projectSandboxId, prewarmSessionChatDaemon]);

  const projectPathSegment = entityPathSegment({ numId: projectNumId });
  const [expandRightSignal, setExpandRightSignal] = useState(0);

  const openThread = (messageId: string) => {
    if (!projectPathSegment) return;
    void navigate({
      to: toInternalRepoHref(
        `${basePath}/projects/${projectPathSegment}/sandbox/replies`,
      ),
      search: (prev) => ({ ...prev, thread: messageId }),
    });
    setExpandRightSignal((n) => n + 1);
  };

  const closeThread = () => {
    if (!projectPathSegment) return;
    void navigate({
      to: toInternalRepoHref(
        `${basePath}/projects/${projectPathSegment}/sandbox/replies`,
      ),
      search: (prev) => ({ ...prev, thread: undefined }),
      replace: true,
    });
  };

  const taskTabs = useProjectTaskTabs({
    basePath,
    projectPathSegment,
    sandboxTab,
    view,
    onShowPanel: () => setExpandRightSignal((n) => n + 1),
  });
  const taskTabRows = useProjectTaskTabRows(projectId, repo._id, taskTabs);
  const onCoordinatorChat =
    view === "coordinator" && sandbox.sandbox.owner !== undefined;
  const shownChat: ProjectShownChat = !onCoordinatorChat
    ? { kind: "eva" }
    : taskTabRows.selectedRow
      ? { kind: "task", taskId: taskTabRows.selectedRow._id }
      : taskTabRows.selectedLoading
        ? { kind: "loading" }
        : { kind: "eva" };

  const openFile = (path: string) => {
    if (simpleSandboxTabs) return;
    if (!projectPathSegment) return;
    void navigate({
      to: toInternalRepoHref(
        `${basePath}/projects/${projectPathSegment}/sandbox/files`,
      ),
      search: (prev) => ({ ...prev, file: path }),
    });
  };

  const openDiffs = (repoRelativePath?: string) => {
    if (simpleSandboxTabs) return;
    if (!projectPathSegment) return;
    void navigate({
      to: toInternalRepoHref(
        `${basePath}/projects/${projectPathSegment}/sandbox/review/diffs/unified`,
      ),
      search: (prev) => ({
        ...prev,
        ...(repoRelativePath ? { diffFile: repoRelativePath } : {}),
      }),
    });
    setExpandRightSignal((n) => n + 1);
  };

  useAgentBrowsingAutoSwitch(sandbox.sandbox.agentBrowsingAt, () => {
    if (!projectPathSegment) return;
    void navigate({
      to: toInternalRepoHref(
        `${basePath}/projects/${projectPathSegment}/sandbox/browser`,
      ),
      search: true,
    });
    setExpandRightSignal((n) => n + 1);
  });

  const openDocument = (docId: string) => {
    if (!projectPathSegment) return;
    void navigate({
      to: toInternalRepoHref(
        `${basePath}/projects/${projectPathSegment}/sandbox/documents`,
      ),
      search: (prev) => ({ ...prev, panelItem: docId }),
    });
    setExpandRightSignal((n) => n + 1);
  };

  const openAgentsTab = () => {
    if (!projectPathSegment) return;
    void navigate({
      to: toInternalRepoHref(
        `${basePath}/projects/${projectPathSegment}/sandbox/agents`,
      ),
      search: true,
    });
    setExpandRightSignal((n) => n + 1);
  };

  const { selectedRow, selectedLoading } = taskTabRows;
  const chatTabs = (
    <ProjectChatTabs
      rows={taskTabRows.rows}
      selected={
        view === "overview"
          ? "overview"
          : view === "task"
            ? null
            : selectedRow === undefined && !selectedLoading
              ? "eva"
              : taskTabs.selected
      }
      evaRunning={chatTurnOpen === true}
      evaUnread={chatUnread && chatTurnOpen !== true}
      isArchived={project?.archivedAt !== undefined}
      onSelectOverview={taskTabs.selectOverview}
      onSelect={taskTabs.select}
      onClose={taskTabs.close}
      onAskEva={taskTabs.askEva}
    />
  );

  if (project === undefined) {
    return <CenteredSpinner label="Loading project" />;
  }

  if (project === null) {
    return (
      <EntityNotFound entityLabel="project" backTo={`${basePath}/projects`} />
    );
  }

  const header = (
    <ChatHeaderRow
      left={breadcrumb}
      right={
        <ProjectDetailHeaderActions
          projectId={projectId}
          project={project}
          repoId={repo._id}
          sandbox={sandbox}
          chatId={chatId}
          chatTurnOpen={chatTurnOpen}
          shownChat={shownChat}
        />
      }
    />
  );

  return (
    <div className="flex h-full min-h-0 w-full flex-col overflow-hidden">
      <ProjectDetailMainContent
        projectId={projectId}
        project={project}
        view={view}
        header={header}
        chatTabs={chatTabs}
        coordinatorContent={
          <ProjectDetailSandboxContent
            projectId={projectId}
            projectNumId={projectNumId}
            project={project}
            repoId={repo._id}
            basePath={basePath}
            sandboxTab={sandboxTab}
            sandbox={sandbox}
            chatTurnOpen={chatTurnOpen}
            sandboxRailWidthPx={sandboxRailWidthPx}
            expandRightSignal={expandRightSignal}
            onThreadOpen={openThread}
            onCloseThread={closeThread}
            taskTabs={taskTabs}
            taskTabRows={taskTabRows}
            header={header}
            chatTabs={chatTabs}
            openFile={openFile}
            openDiffs={openDiffs}
            openAgentsTab={openAgentsTab}
            openDocument={openDocument}
          />
        }
        basePath={basePath}
        selectedTaskId={selectedTaskId}
        selectedTaskStatus={selectedTaskStatus}
      />
    </div>
  );
}
