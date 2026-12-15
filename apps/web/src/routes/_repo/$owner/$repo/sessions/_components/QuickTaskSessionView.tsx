import type { ReactNode } from "react";
import { useQuery } from "convex-helpers/react/cache/hooks";
import { api, type Id } from "@eva/backend";
import { Spinner } from "@vvedantb/ui";
import { EntityNotFound } from "@/lib/components/EntityNotFound";
import { useRepo } from "@/lib/contexts/RepoContext";
import { isTaskRouteSandboxTab } from "@/lib/search-params";
import { QuickTaskDetailShell } from "../../quick-tasks/_components/QuickTaskDetailShell";
import { QUICK_TASK_SESSION_DETAIL_SEGMENT } from "@eva/shared/quickTaskSessionPage";
import {
  QuickTaskTaskPageContent,
  quickTaskSessionPaths,
} from "../../quick-tasks/_components/QuickTaskTaskPageContent";
import type { QuickTaskRouteState } from "../../quick-tasks/_utils/useQuickTaskRouteState";

interface QuickTaskSessionViewProps {
  taskId: Id<"agentTasks">;
  sessionNumId: number;
  sandboxTab: string;
  projectFallback: ReactNode;
}

/**
 * A quick task opened at its session's address: the quick task layout, its
 * Task surface at `/sessions/N/task` and its sandbox tabs at `/sessions/N/<tab>`.
 */
export function QuickTaskSessionView({
  taskId,
  sessionNumId,
  sandboxTab,
  projectFallback,
}: QuickTaskSessionViewProps) {
  const { basePath } = useRepo();
  const task = useQuery(api.agentTasks.get, { id: taskId });

  if (task === undefined) {
    return (
      <div className="flex h-full items-center justify-center">
        <Spinner size="lg" />
      </div>
    );
  }
  if (task === null) return <EntityNotFound entityLabel="task" />;
  if (task.projectId !== undefined) return projectFallback;

  const routeState: QuickTaskRouteState =
    sandboxTab === QUICK_TASK_SESSION_DETAIL_SEGMENT
      ? { surface: "detail", detailTab: "activity" }
      : {
          surface: "sandbox",
          sandboxTab: isTaskRouteSandboxTab(sandboxTab) ? sandboxTab : "preview",
          detailTab: "activity",
        };

  return (
    <QuickTaskDetailShell
      taskId={taskId}
      taskNumId={sessionNumId}
      detailTab={routeState.detailTab}
      navSurface={routeState.surface}
      sandboxTab={routeState.sandboxTab}
    >
      <QuickTaskTaskPageContent
        taskId={taskId}
        routeState={routeState}
        paths={quickTaskSessionPaths(basePath, sessionNumId)}
      />
    </QuickTaskDetailShell>
  );
}
