import { usePerAppRows } from "@eva/shared/appFilter";
import { useLocalStorage } from "usehooks-ts";
import {
  useQuickTaskColumns as useSharedQuickTaskColumns,
  type QuickTaskColumns,
  type QuickTaskPageRow,
} from "@eva/shared/quickTaskColumns";
import { useQueryStates } from "nuqs";
import {
  QUICK_TASK_FILTERS_STORAGE_KEY,
  QUICK_TASK_LOCAL_DEFAULTS,
  QUICK_TASK_VIEWS,
  type QuickTaskLocalFilters,
  type QuickTaskView,
} from "./_utils/quickTaskViewStorage";
import type { FunctionReturnType } from "convex/server";
import { api, type Id } from "@eva/backend";
import {
  QUICK_TASK_SORT_DEFAULTS,
  quickTaskTodoDrafts,
  type QuickTaskListFilters,
} from "@eva/shared";
import {
  searchParser,
  statusesParser,
  quickTaskSortDirParser,
  quickTaskSortFieldParser,
  quickTaskTimeRangeParser,
  quickTaskUserParser,
  quickTaskAssigneeParser,
  quickTaskTagsParser,
} from "@/lib/search-params";

export { QUICK_TASK_VIEWS, type QuickTaskView };

interface QuickTaskFilters extends QuickTaskListFilters {
  view: QuickTaskView;
}

export function useQuickTaskFilters(): [
  QuickTaskFilters,
  (patch: Partial<QuickTaskFilters>) => void,
] {
  const [localFilters, setLocalFilters] =
    useLocalStorage<QuickTaskLocalFilters>(
      QUICK_TASK_FILTERS_STORAGE_KEY,
      QUICK_TASK_LOCAL_DEFAULTS,
    );

  const [urlFilters, setUrlFilters] = useQueryStates({
    q: searchParser,
    user: quickTaskUserParser,
    assignee: quickTaskAssigneeParser,
    tags: quickTaskTagsParser,
    sortField: quickTaskSortFieldParser,
    sortDir: quickTaskSortDirParser,
    timeRange: quickTaskTimeRangeParser,
    statuses: statusesParser,
  });

  const merged = { ...QUICK_TASK_LOCAL_DEFAULTS, ...localFilters };
  const local: QuickTaskLocalFilters = {
    view: merged.view === "list" ? "list" : "kanban",
  };
  const { sortField, sortDir, ...url } = urlFilters;
  const filters: QuickTaskFilters = {
    ...local,
    ...url,
    sortField: sortField ?? QUICK_TASK_SORT_DEFAULTS.sortField,
    sortDir: sortDir ?? QUICK_TASK_SORT_DEFAULTS.sortDir,
  };

  const setParams = (patch: Partial<QuickTaskFilters>) => {
    const { view, ...urlPatch } = patch;
    if (view !== undefined) {
      setLocalFilters((prev) => ({ ...prev, view }));
    }
    if (Object.keys(urlPatch).length > 0) {
      void setUrlFilters(urlPatch);
    }
  };

  return [filters, setParams];
}

export type QuickTask = QuickTaskPageRow;
export type { QuickTaskColumns };

/** The board's paged status columns under the page's filters (`useQuickTaskColumns` in `@eva/shared`). */
export function useQuickTaskColumns(
  repoIds: readonly Id<"githubRepos">[] | undefined,
): QuickTaskColumns {
  const [filters] = useQuickTaskFilters();
  return useSharedQuickTaskColumns(repoIds, filters);
}

/**
 * The current user's quick-task drafts the To Do group shows, under the
 * list's filters (`quickTaskTodoDrafts`). Shares the drafts query cache
 * with the page's `?draft=` modal.
 */
export function useQuickTaskTodoDrafts(repoIds: readonly Id<"githubRepos">[]) {
  const [filters] = useQuickTaskFilters();
  const drafts = usePerAppRows<
    FunctionReturnType<typeof api.agentTasks.listDrafts>[number]
  >(api.agentTasks.listDrafts, "quick-task-drafts", repoIds);
  return quickTaskTodoDrafts(drafts ?? [], filters);
}
