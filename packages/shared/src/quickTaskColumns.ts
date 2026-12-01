import { api, type Id } from "@eva/backend";
import { useQueries } from "convex-helpers/react/cache/hooks";
import { getFunctionName, type FunctionReturnType } from "convex/server";
import { stableRequest, usePagedColumns } from "./pagedColumns";
import { quickTaskQueryFilters, quickTaskQueryNow, type QuickTaskListFilters } from "./quickTaskFilters";
import { TASK_STATUSES, type DisplayTaskStatus } from "./taskMeta";

/** A row of a quick-task column page: a task with its last run, busy state and sandbox status. */
export type QuickTaskPageRow = FunctionReturnType<typeof api.agentTasks.listQuickTaskPage>["page"][number];

/** A column's count; `capped` means the server stopped counting, so `count` is a lower bound. */
export type QuickTaskColumnCount = FunctionReturnType<typeof api.agentTasks.countQuickTasks>;

const QUICK_TASK_PAGE_SIZE = 30;

/**
 * The quick-task status columns (web board and list, phone list), paged on
 * the server with the list's search, filters and sort
 * (`agentTasks.listQuickTaskPage`), and each column's count under the same
 * filters (`agentTasks.countQuickTasks`). Hidden statuses load nothing.
 * `tasks` is every loaded row in column order, or undefined until each shown
 * column has its first page; `total` sums the shown columns' counts.
 */
export function useQuickTaskColumns(repoIds: readonly Id<"githubRepos">[] | undefined, filters: QuickTaskListFilters) {
  const queryFilters = { ...quickTaskQueryFilters(filters), now: quickTaskQueryNow(filters.timeRange) };
  const shown = new Set<DisplayTaskStatus>(filters.statuses);
  const argsFor = (status: DisplayTaskStatus) =>
    repoIds === undefined || !shown.has(status) ? null : { ...queryFilters, repoIds: [...repoIds], status };
  const column = usePagedColumns(api.agentTasks.listQuickTaskPage, TASK_STATUSES, argsFor, QUICK_TASK_PAGE_SIZE);
  const countQuery = api.agentTasks.countQuickTasks;
  const countArgs = TASK_STATUSES.flatMap((status) => {
    const args = argsFor(status);
    return args === null ? [] : [{ status, args }];
  });
  const counts: Record<string, QuickTaskColumnCount | Error | undefined> = useQueries(
    stableRequest(`${getFunctionName(countQuery)}:${JSON.stringify(countArgs)}`, () =>
      Object.fromEntries(countArgs.map(({ status, args }) => [status, { query: countQuery, args }])),
    ),
  );
  const count = (status: string): QuickTaskColumnCount | undefined => {
    const result = counts[status];
    return result instanceof Error ? undefined : result;
  };
  const shownStatuses = TASK_STATUSES.filter((status) => shown.has(status));
  const loading = repoIds === undefined || shownStatuses.some((status) => column(status).status === "loading");
  return {
    column,
    count,
    tasks: loading ? undefined : shownStatuses.flatMap((status) => column(status).rows),
    total: shownStatuses.reduce((sum, status) => sum + (count(status)?.count ?? 0), 0),
  };
}

export type QuickTaskColumns = ReturnType<typeof useQuickTaskColumns>;
