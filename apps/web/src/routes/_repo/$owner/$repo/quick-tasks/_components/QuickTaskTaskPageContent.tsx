import { useSimpleViewPart } from "@eva/shared/experimentalFlags";
import { quickTaskSessionHref } from "@eva/shared/quickTaskSessionPage";
import type { Id } from "@eva/backend";
import { useRepo } from "@/lib/contexts/RepoContext";
import { useNavigate, useParams } from "@tanstack/react-router";
import { TaskDetailInline } from "@/lib/components/tasks/TaskDetailInline";
import { EntityNotFound } from "@/lib/components/EntityNotFound";
import type { TaskDetailTab } from "@/lib/components/tasks/_components/task-detail-constants";
import type { TaskRouteSandboxTab } from "@/lib/search-params";
import type { QuickTaskRouteState } from "../_utils/useQuickTaskRouteState";
import { useQuickTaskNav } from "../_utils/useQuickTaskNeighbors";
import { toInternalRepoHref } from "@/lib/utils/repoUrl";
import { HiddenSandboxTabRedirect } from "@/lib/components/sandbox/HiddenSandboxTabRedirect";
import {
  useIsHiddenSandboxTab,
} from "@/lib/hooks/simpleViewHidden";

/**
 * Where a quick task's surfaces live. A quick task opens at its session's
 * address (Task at `/sessions/N/task`, sandbox tabs at `/sessions/N/<tab>`);
 * the Quick Tasks list's side pane keeps `/quick-tasks/N` until that page goes.
 */
export interface QuickTaskPaths {
  detail: string;
  sandbox: (tab: TaskRouteSandboxTab) => string;
  close: string;
  hiddenTabRoute?: "/$owner/$repo/quick-tasks/$numId/sandbox/$sandboxTab";
}

/** `QuickTaskPaths` for the Quick Tasks list's side pane. */
export function quickTaskListPaths(
  basePath: string,
  segment: string,
): QuickTaskPaths {
  const detail = `${basePath}/quick-tasks/${segment}`;
  return {
    detail,
    sandbox: (tab) =>
      tab === "review"
        ? `${detail}/sandbox/review/diffs/unified`
        : `${detail}/sandbox/${tab}`,
    close: `${basePath}/quick-tasks`,
    hiddenTabRoute: "/$owner/$repo/quick-tasks/$numId/sandbox/$sandboxTab",
  };
}

/** `QuickTaskPaths` for a quick task opened at its session's address. */
export function quickTaskSessionPaths(
  basePath: string,
  sessionNumId: number,
): QuickTaskPaths {
  return {
    detail: quickTaskSessionHref(basePath, sessionNumId, undefined),
    sandbox: (tab) => quickTaskSessionHref(basePath, sessionNumId, tab),
    close: `${basePath}/sessions`,
  };
}

interface QuickTaskTaskPageContentProps {
  taskId: Id<"agentTasks">;
  routeState: QuickTaskRouteState;
  paths?: QuickTaskPaths;
}

export function QuickTaskTaskPageContent({
  taskId,
  routeState,
  paths: pathsProp,
}: QuickTaskTaskPageContentProps) {
  const navigate = useNavigate();
  const { basePath } = useRepo();
  const simpleSandboxTabs = useSimpleViewPart("sandboxTabs");
  const isHiddenTab = useIsHiddenSandboxTab();
  const params = useParams({ strict: false });
  const pathSegment =
    typeof params.numId === "string" ? params.numId : undefined;

  const { allTags } = useQuickTaskNav();
  const paths =
    pathsProp ??
    (pathSegment ? quickTaskListPaths(basePath, pathSegment) : undefined);

  const routing = (() => {
    if (!paths) return undefined;

    if (routeState.surface === "sandbox") {
      const sandboxTab = routeState.sandboxTab;
      return {
        mode: "quick-sandbox" as const,
        quick: {
          sandboxTab,
          onSandboxTabChange: (tab: TaskRouteSandboxTab) => {
            void navigate({
              to: toInternalRepoHref(paths.sandbox(tab)),
              search: true,
            });
          },
          onExitSandboxView: () => {
            navigate({
              to: toInternalRepoHref(paths.detail),
              search: (prev) => prev,
            });
          },
          onOpenFile: (path: string) => {
            if (isHiddenTab("files")) return;
            navigate({
              to: toInternalRepoHref(paths.sandbox("files")),
              search: (prev) => ({ ...prev, file: path }),
            });
          },
          onOpenDocument: (docId: string) => {
            void navigate({
              to: toInternalRepoHref(paths.sandbox("documents")),
              search: (prev) => ({ ...prev, panelItem: docId }),
            });
          },
          onOpenThread: (rootId: string) => {
            void navigate({
              to: toInternalRepoHref(paths.sandbox("replies")),
              search: (prev) => ({ ...prev, thread: rootId }),
            });
          },
          onViewDiff: (repoRelativePath?: string) => {
            if (simpleSandboxTabs) return;
            void navigate({
              to: toInternalRepoHref(paths.sandbox("review")),
              search: (prev) => ({
                ...prev,
                ...(repoRelativePath ? { diffFile: repoRelativePath } : {}),
              }),
            });
          },
        },
      };
    }

    const detailTab: TaskDetailTab = routeState.detailTab;
    return {
      mode: "quick-detail" as const,
      quick: {
        detailTab,
        onDetailTabChange: (_tab: TaskDetailTab) => {
          navigate({
            to: toInternalRepoHref(paths.detail),
            search: (prev) => prev,
          });
        },
        onOpenSandboxView: (sandboxTab: TaskRouteSandboxTab) => {
          void navigate({
            to: toInternalRepoHref(paths.sandbox(sandboxTab)),
            search: (prev) => prev,
          });
        },
      },
    };
  })();

  if (!paths || !routing) {
    return (
      <EntityNotFound
        entityLabel="task"
        backTo={`${basePath}/quick-tasks`}
        backLabel="Back to Quick Tasks"
      />
    );
  }

  const ownerParam = params.owner;
  const repoParam = params.repo;
  const sandboxTab =
    routeState.surface === "sandbox" ? routeState.sandboxTab : undefined;

  return (
    <>
      {pathSegment &&
      paths.hiddenTabRoute !== undefined &&
      sandboxTab !== undefined &&
      typeof ownerParam === "string" &&
      typeof repoParam === "string" ? (
        <HiddenSandboxTabRedirect
          activeTab={sandboxTab}
          to={paths.hiddenTabRoute}
          params={{
            owner: ownerParam,
            repo: repoParam,
            numId: pathSegment,
          }}
        />
      ) : null}
      <TaskDetailInline
        onClose={() =>
          navigate({
            to: toInternalRepoHref(paths.close),
            search: (prev) => prev,
          })
        }
        taskId={taskId}
        allTags={allTags}
        routing={routing}
      />
    </>
  );
}
