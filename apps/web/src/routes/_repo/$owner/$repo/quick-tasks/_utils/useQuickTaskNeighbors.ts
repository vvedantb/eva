import { useQuery } from "convex-helpers/react/cache/hooks";
import { useNavigate } from "@tanstack/react-router";
import { api } from "@eva/backend";
import type { Id } from "@eva/backend";
import { useRepo } from "@/lib/contexts/RepoContext";
import { entityPathSegment } from "@/lib/numId";
import { applyQuickTaskFilters, groupByTaskStatus } from "@eva/shared";
import { useQuickTaskFilters } from "../_utils";
import type { TaskRouteSandboxTab } from "@/lib/search-params";
import { toInternalRepoHref } from "@/lib/utils/repoUrl";

/**
 * The open task's lean repo task list (`agentTasks.listQuickTaskNav`) with the
 * list search applied, and every tag on it (`[]` while loading). The shell
 * and the page content call it with the same args, so they share one
 * subscription.
 */
export function useQuickTaskNav() {
  const { repo } = useRepo();
  const [filters] = useQuickTaskFilters();
  const tasks = useQuery(api.agentTasks.listQuickTaskNav, {
    repoId: repo._id,
    q: filters.q,
    withLastRun: filters.sortField === "lastRun",
  });
  const allTags = [
    ...new Set((tasks ?? []).flatMap((task) => task.tags ?? [])),
  ].sort();
  return { tasks, allTags, filters };
}

interface UseQuickTaskNeighborsArgs {
  taskId: string;
  navSurface: "detail" | "sandbox";
  sandboxTab?: TaskRouteSandboxTab;
}

/**
 * Shared prev/next + back navigation for an open quick task. Walks the same
 * filtered+grouped task order the list/kanban renders, so stepping through
 * tasks matches their visual order. Used by both the full-page detail shell and
 * the list-view master/detail split, keeping the two surfaces in sync.
 */
export function useQuickTaskNeighbors({
  taskId,
  navSurface,
  sandboxTab,
}: UseQuickTaskNeighborsArgs) {
  const navigate = useNavigate();
  const { basePath } = useRepo();
  const { tasks, allTags, filters } = useQuickTaskNav();

  const selectedTask = tasks?.find((t) => t._id === taskId);

  const orderedTasks = groupByTaskStatus(
    applyQuickTaskFilters(
      (tasks ?? []).filter((task) => task.matchesSearch),
      { ...filters, q: "" },
    ),
  ).flatMap((section) => section.tasks);

  const neighborIds = (() => {
    if (orderedTasks.length === 0) {
      return { prevTaskId: null, nextTaskId: null };
    }
    const idx = orderedTasks.findIndex((t) => t._id === taskId);
    if (idx === -1) return { prevTaskId: null, nextTaskId: null };
    return {
      prevTaskId: idx > 0 ? orderedTasks[idx - 1]._id : null,
      nextTaskId:
        idx < orderedTasks.length - 1 ? orderedTasks[idx + 1]._id : null,
    };
  })();
  const { prevTaskId, nextTaskId } = neighborIds;

  const goToTask = (id: Id<"agentTasks">) => {
    const task = orderedTasks.find((t) => t._id === id);
    const segment = task ? entityPathSegment(task) : null;
    if (!segment) return;
    if (navSurface === "sandbox" && sandboxTab) {
      if (sandboxTab === "review") {
        void navigate({
          to: toInternalRepoHref(
            `${basePath}/quick-tasks/${segment}/sandbox/review/diffs/unified`,
          ),
          search: (prev) => prev,
        });
        return;
      }
      void navigate({
        to: toInternalRepoHref(
          `${basePath}/quick-tasks/${segment}/sandbox/${sandboxTab}`,
        ),
        search: (prev) => prev,
      });
      return;
    }
    navigate({
      to: toInternalRepoHref(`${basePath}/quick-tasks/${segment}`),
      search: (prev) => prev,
    });
  };

  return {
    tasks,
    allTags,
    selectedTask,
    prevTaskId,
    nextTaskId,
    handleNavigatePrev: () => {
      if (prevTaskId) goToTask(prevTaskId);
    },
    handleNavigateNext: () => {
      if (nextTaskId) goToTask(nextTaskId);
    },
    handleBack: () => {
      navigate({
        to: toInternalRepoHref(`${basePath}/quick-tasks`),
        search: (prev) => prev,
      });
    },
  };
}
