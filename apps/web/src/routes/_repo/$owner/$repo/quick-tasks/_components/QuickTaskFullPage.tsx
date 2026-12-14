import { CenteredSpinner } from "@vvedantb/ui";
import { Navigate } from "@tanstack/react-router";
import { useRepo } from "@/lib/contexts/RepoContext";
import { PageWrapper } from "@/lib/components/PageWrapper";
import { EntityNotFound } from "@/lib/components/EntityNotFound";
import { useAgentTaskByNumId } from "@/lib/useResolveByNumId";
import { useQuickTaskRouteState } from "../_utils/useQuickTaskRouteState";
import { QuickTaskDetailShell } from "./QuickTaskDetailShell";
import { QuickTaskSessionRedirect } from "./QuickTaskSessionRedirect";
import { QuickTaskTaskPageContent } from "./QuickTaskTaskPageContent";

/**
 * A quick task address outside list view. It opens at its session's address
 * (`QuickTaskSessionRedirect`); a task with no session yet (a draft) stays
 * here. It reads only the task, so opening it does not wait on the board.
 */
export function QuickTaskFullPage({ numIdParam }: { numIdParam: string }) {
  const { basePath, repoId } = useRepo();
  const routeState = useQuickTaskRouteState();
  const taskResolve = useAgentTaskByNumId(numIdParam, repoId);

  if (taskResolve.redirectTo !== null) {
    return <Navigate to={taskResolve.redirectTo} search={true} replace />;
  }

  if (taskResolve.status === "loading") {
    return (
      <PageWrapper title="Quick Tasks" fillHeight layout="flush">
        <CenteredSpinner label="Loading task" />
      </PageWrapper>
    );
  }

  if (taskResolve.convexId === null || routeState === null) {
    return (
      <PageWrapper title="Quick Tasks" fillHeight layout="flush">
        <EntityNotFound
          entityLabel="task"
          backTo={`${basePath}/quick-tasks`}
          backLabel="Back to Quick Tasks"
        />
      </PageWrapper>
    );
  }

  return (
    <QuickTaskSessionRedirect
      taskId={taskResolve.convexId}
      sandboxTab={routeState.sandboxTab}
    >
      <QuickTaskDetailShell
        taskId={taskResolve.convexId}
        taskNumId={taskResolve.numId ?? undefined}
        detailTab={routeState.detailTab}
        navSurface={routeState.surface}
        sandboxTab={routeState.sandboxTab}
      >
        <QuickTaskTaskPageContent
          taskId={taskResolve.convexId}
          routeState={routeState}
        />
      </QuickTaskDetailShell>
    </QuickTaskSessionRedirect>
  );
}
