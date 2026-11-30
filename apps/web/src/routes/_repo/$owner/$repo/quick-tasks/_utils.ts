import { usePerAppRows } from "@/lib/hooks/usePerAppQueries";
import { useLocalStorage } from "usehooks-ts";
import { useQueries } from "convex/react";
import { getFunctionName } from "convex/server";
import { stableRequest, usePagedColumns } from "@eva/shared/pagedColumns";
import { useQueryStates } from "nuqs";
import type { FunctionReturnType } from "convex/server";
import { api, type Id } from "@eva/backend";
import {
  QUICK_TASK_SORT_DEFAULTS,
  TASK_STATUSES,
  quickTaskQueryFilters,
  quickTaskQueryNow,
  quickTaskTodoDrafts,
  type DisplayTaskStatus,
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

/** Quick task views in their toolbar order (the content slides by it). */
export const QUICK_TASK_VIEWS = ["kanban", "list"] as const;
export type QuickTaskView = (typeof QUICK_TASK_VIEWS)[number];

interface QuickTaskFilters extends QuickTaskListFilters {
  view: QuickTaskView;
}

interface QuickTaskLocalFilters {
  view: QuickTaskView;
}

const LOCAL_DEFAULTS: QuickTaskLocalFilters = {
  view: "kanban",
};

const STORAGE_KEY = "quick-task-filters-v2";

export function useQuickTaskFilters(): [
  QuickTaskFilters,
  (patch: Partial<QuickTaskFilters>) => void,
] {
  const [localFilters, setLocalFilters] =
    useLocalStorage<QuickTaskLocalFilters>(STORAGE_KEY, LOCAL_DEFAULTS);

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

  const merged = { ...LOCAL_DEFAULTS, ...localFilters };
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

export type QuickTask = FunctionReturnType<
  typeof api.agentTasks.listQuickTaskPage
>["page"][number];

const QUICK_TASK_PAGE_SIZE = 30;

type ColumnCount = FunctionReturnType<typeof api.agentTasks.countQuickTasks>;

/**
 * The quick-task board's status columns, paged on the server with the list's
 * search, filters and sort (`agentTasks.listQuickTaskPage`), and each column's
 * count under the same filters (`agentTasks.countQuickTasks`). Hidden statuses
 * load nothing. `tasks` is every loaded row in column order, or undefined
 * until each shown column has its first page.
 */
export function useQuickTaskColumns(
  repoIds: readonly Id<"githubRepos">[] | undefined,
) {
  const [filters] = useQuickTaskFilters();
  const queryFilters = {
    ...quickTaskQueryFilters(filters),
    now: quickTaskQueryNow(filters.timeRange),
  };
  const shown = new Set<DisplayTaskStatus>(filters.statuses);
  const argsFor = (status: DisplayTaskStatus) =>
    repoIds === undefined || !shown.has(status)
      ? null
      : { ...queryFilters, repoIds: [...repoIds], status };
  const column = usePagedColumns(
    api.agentTasks.listQuickTaskPage,
    TASK_STATUSES,
    argsFor,
    QUICK_TASK_PAGE_SIZE,
  );
  const countQuery = api.agentTasks.countQuickTasks;
  const countArgs = TASK_STATUSES.flatMap((status) => {
    const args = argsFor(status);
    return args === null ? [] : [{ status, args }];
  });
  const counts: Record<string, ColumnCount | Error | undefined> = useQueries(
    stableRequest(
      `${getFunctionName(countQuery)}:${JSON.stringify(countArgs)}`,
      () =>
        Object.fromEntries(
          countArgs.map(({ status, args }) => [
            status,
            { query: countQuery, args },
          ]),
        ),
    ),
  );
  const count = (status: string): ColumnCount | undefined => {
    const result = counts[status];
    return result instanceof Error ? undefined : result;
  };
  const shownStatuses = TASK_STATUSES.filter((status) => shown.has(status));
  const loading =
    repoIds === undefined ||
    shownStatuses.some((status) => column(status).status === "loading");
  return {
    column,
    count,
    tasks: loading
      ? undefined
      : shownStatuses.flatMap((status) => column(status).rows),
    total: shownStatuses.reduce(
      (sum, status) => sum + (count(status)?.count ?? 0),
      0,
    ),
  };
}

export type QuickTaskColumns = ReturnType<typeof useQuickTaskColumns>;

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
