import type { ReactNode } from "react";
import { Navigate } from "@tanstack/react-router";
import { useQuery } from "convex-helpers/react/cache/hooks";
import { api, type Doc } from "@eva/backend";
import {
  SESSION_TASK_SEGMENT,
  sessionOpensOnTask,
} from "@eva/shared/quickTaskSessionPage";
import { Spinner, TabsTransition } from "@vvedantb/ui";
import { ChatHeaderRow } from "@/lib/components/ChatPageWrapper";
import { EntityNotFound } from "@/lib/components/EntityNotFound";
import {
  HeaderActionsSlot,
  HeaderActionsSlotProvider,
} from "@/lib/components/HeaderActionsSlot";
import {
  SANDBOX_SURFACES,
  SandboxSurfaceTabs,
  type SandboxSurface,
} from "@/lib/components/sandbox/SandboxSurfaceTabs";
import { useChatUnread } from "@/lib/components/sandbox/useChatUnread";
import { TaskSubscribers } from "@/lib/components/tasks/_components/TaskSubscribers";
import { TaskDetailInline } from "@/lib/components/tasks/TaskDetailInline";
import { useTaskAgentActive } from "@/lib/components/tasks/taskAgentActivity";
import { canViewTaskSandbox } from "@/lib/components/tasks/useTaskDetailControls";
import { useEntityDocumentTitle } from "@/lib/hooks/useDocumentTitle";
import { SessionRepoBadges } from "./SessionRepoBadges";
import { SessionBreadcrumb } from "./SessionBreadcrumb";

interface SessionTaskPageProps {
  session: Doc<"sessions">;
  params: { owner: string; repo: string; numId: string };
  routeTab: string | undefined;
  isActiveRoute: boolean;
  sandbox: (header: ReactNode) => ReactNode;
  onSurfaceChange: (surface: SandboxSurface) => void;
}

export function SessionTaskPage({
  session,
  params,
  routeTab,
  isActiveRoute,
  sandbox,
  onSurfaceChange,
}: SessionTaskPageProps) {
  const taskId = session._id;
  const task = useQuery(api.sessions.getWork, { id: taskId });
  const runFacts = useQuery(api.sessions.getRunFacts, { sessionId: taskId });
  const mainChat = useQuery(api.sessionChats.resolveForSession, {
    sessionId: session._id,
  });
  const isAgentActive = useTaskAgentActive(mainChat?._id);
  const hasUnread = useChatUnread(mainChat?._id);
  const surface: SandboxSurface =
    routeTab === SESSION_TASK_SEGMENT ? "main" : "sandbox";
  useEntityDocumentTitle(session.title, isActiveRoute && surface === "main");

  if (task === undefined) {
    return (
      <div className="flex h-full items-center justify-center">
        <Spinner size="lg" />
      </div>
    );
  }
  if (task === null) return <EntityNotFound entityLabel="session" />;
  if (routeTab === undefined) {
    if (!isActiveRoute) return null;
    return (
      <Navigate
        to="/$owner/$repo/sessions/$numId/$sandboxTab"
        params={{
          ...params,
          sandboxTab: sessionOpensOnTask(task.workStatus)
            ? SESSION_TASK_SEGMENT
            : "preview",
        }}
        search={true}
        replace
      />
    );
  }

  const showSwitch =
    surface === "sandbox" ||
    canViewTaskSandbox(task.workStatus, session, runFacts?.hasRuns ?? false);

  const header = (
    <>
      <ChatHeaderRow
        left={
          <>
            <div className="min-w-0 flex-1">
              <SessionBreadcrumb sessionId={session._id} title={session.title} />
            </div>
            <SessionRepoBadges sessionId={session._id} />
          </>
        }
        right={
          <div className="flex shrink-0 items-center gap-1.5 sm:gap-2">
            <TaskSubscribers taskId={taskId} />
            <HeaderActionsSlot />
          </div>
        }
      />
      {showSwitch ? (
        <SandboxSurfaceTabs
          mainLabel="Task"
          surface={surface}
          isSandboxActive={session.status === "active"}
          isSandboxStarting={session.status === "starting"}
          isSandboxStopping={session.status === "stopping"}
          isAgentActive={isAgentActive}
          hasUnread={hasUnread}
          onSurfaceChange={onSurfaceChange}
        />
      ) : null}
    </>
  );

  return (
    <HeaderActionsSlotProvider>
      <div className="flex h-full min-h-0 w-full flex-col overflow-hidden">
        <TabsTransition
          value={surface}
          order={SANDBOX_SURFACES}
          className="flex min-h-0 flex-1 flex-col overflow-hidden"
          panelClassName="flex min-h-0 flex-1 flex-col overflow-hidden"
        >
          {surface === "main" ? (
            <>
              {header}
              <div className="relative flex min-h-0 min-w-0 flex-1 flex-col overflow-hidden p-3 pt-0">
                <div className="mx-auto flex min-h-0 w-full max-w-7xl flex-1 flex-col overflow-hidden">
                  <TaskDetailInline
                    taskId={taskId}
                    routing={{
                      mode: "session-task",
                      onOpenSandbox: () => onSurfaceChange("sandbox"),
                    }}
                  />
                </div>
              </div>
            </>
          ) : (
            <div className="relative flex min-h-0 min-w-0 flex-1 flex-col overflow-hidden">
              {sandbox(header)}
            </div>
          )}
        </TabsTransition>
      </div>
    </HeaderActionsSlotProvider>
  );
}
