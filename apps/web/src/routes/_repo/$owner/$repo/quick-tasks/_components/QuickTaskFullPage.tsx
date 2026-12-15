import { CenteredSpinner } from "@vvedantb/ui";
import { Navigate } from "@tanstack/react-router";
import { useRepo } from "@/lib/contexts/RepoContext";
import { PageWrapper } from "@/lib/components/PageWrapper";
import { EntityNotFound } from "@/lib/components/EntityNotFound";
import { useAgentTaskByNumId } from "@/lib/useResolveByNumId";
import { useQuickTaskRouteState } from "../_utils/useQuickTaskRouteState";
import { QuickTaskDetailShell } from "./QuickTaskDetailShell";
import { useQuickTaskSessionHref } from "../_utils/useQuickTaskSessionHref";
import { QuickTaskTaskPageContent } from "./QuickTaskTaskPageContent";

/**
 * A quick task address outside list view. It opens at its session's address
 * (`useQuickTaskSessionHref`; the route loader redirects a link before this
 * draws); a task with no session yet (a draft) stays here. It reads only the
 * task and its session page, side by side, so it does not wait on the board.
 */
export function QuickTaskFullPage({ numIdParam }: { numIdParam: string }) {
  const { basePath, repoId } = useRepo();
  const routeState = useQuickTaskRouteState();
  const taskResolve = useAgentTaskByNumId(numIdParam, repoId);
  const sessionHref = useQuickTaskSessionHref(taskResolve.numId, {
    sandboxTab: routeState?.sandboxTab,
    sessionRecordsOnly: false,
  });

  if (taskResolve.redirectTo !== null) {
    return <Navigate to={taskResolve.redirectTo} search={true} replace />;
  }

  if (sessionHref) {
    return <Navigate to={sessionHref} search={true} replace />;
  }

  if (taskResolve.status === "loading" || sessionHref === undefined) {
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
  );
}
