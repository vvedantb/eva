import { CenteredSpinner } from "@vvedantb/ui";
import { Navigate } from "@tanstack/react-router";
import { useRepo } from "@/lib/contexts/RepoContext";
import { PageWrapper } from "@/lib/components/PageWrapper";
import { EntityNotFound } from "@/lib/components/EntityNotFound";
import { useAgentTaskByNumId } from "@/lib/useResolveByNumId";
import { useQuickTaskRouteState } from "../_utils/useQuickTaskRouteState";
import { QuickTaskDetailShell } from "./QuickTaskDetailShell";
import { QuickTaskTaskPageContent } from "./QuickTaskTaskPageContent";

/**
 * A quick task address outside list view: the task on its own page. It reads
 * only the task, so opening it does not wait on the board's queries.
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
      <PageWrapper title="Quick Tasks" fillHeight childPadding={false}>
        <CenteredSpinner label="Loading task" />
      </PageWrapper>
    );
  }

  if (taskResolve.convexId === null || routeState === null) {
    return (
      <PageWrapper title="Quick Tasks" fillHeight childPadding={false}>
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
      sandboxTab={
        routeState.surface === "sandbox" ? routeState.sandboxTab : undefined
      }
    >
      <QuickTaskTaskPageContent
        taskId={taskResolve.convexId}
        routeState={routeState}
      />
    </QuickTaskDetailShell>
  );
}
