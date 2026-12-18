import { usePerAppRows } from "@eva/shared/appFilter";
import {
  useQuickTaskColumns as useSharedQuickTaskColumns,
  type QuickTaskColumns,
  type QuickTaskPageRow,
} from "@eva/shared/quickTaskColumns";
import { useQueryStates } from "nuqs";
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
  quickTaskTagsParser,
} from "@/lib/search-params";

export function useQuickTaskFilters(): [
  QuickTaskListFilters,
  (patch: Partial<QuickTaskListFilters>) => void,
] {
  const [urlFilters, setUrlFilters] = useQueryStates({
    q: searchParser,
    user: quickTaskUserParser,
    tags: quickTaskTagsParser,
    sortField: quickTaskSortFieldParser,
    sortDir: quickTaskSortDirParser,
    timeRange: quickTaskTimeRangeParser,
    statuses: statusesParser,
  });

  const { sortField, sortDir, ...url } = urlFilters;
  const filters: QuickTaskListFilters = {
    ...url,
    sortField: sortField ?? QUICK_TASK_SORT_DEFAULTS.sortField,
    sortDir: sortDir ?? QUICK_TASK_SORT_DEFAULTS.sortDir,
  };

  const setParams = (patch: Partial<QuickTaskListFilters>) => {
    void setUrlFilters(patch);
  };

  return [filters, setParams];
}

export type QuickTask = QuickTaskPageRow;
export type { QuickTaskColumns };

export function useQuickTaskColumns(
  repoIds: readonly Id<"githubRepos">[] | undefined,
): QuickTaskColumns {
  const [filters] = useQuickTaskFilters();
  return useSharedQuickTaskColumns(repoIds, filters);
}

export function useQuickTaskTodoDrafts(repoIds: readonly Id<"githubRepos">[]) {
  const [filters] = useQuickTaskFilters();
  const drafts = usePerAppRows<
    FunctionReturnType<typeof api.agentTasks.listDrafts>[number]
  >(api.agentTasks.listDrafts, "quick-task-drafts", repoIds);
  return quickTaskTodoDrafts(drafts ?? [], filters);
}
