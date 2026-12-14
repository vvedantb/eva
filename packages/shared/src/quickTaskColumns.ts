import { api, type Id } from "@eva/backend";
import type { OptimisticLocalStore } from "convex/browser";
import { useQueries } from "convex-helpers/react/cache/hooks";
import { getFunctionName, type FunctionArgs, type FunctionReturnType, type PaginationOptions, type PaginationResult } from "convex/server";
import { lastResultStore, pageArgs, stableRequest, usePagedColumns } from "./pagedColumns";
import { QUICK_TASK_COUNT_CAP, quickTaskQueryFilters, quickTaskQueryNow, type QuickTaskListFilters } from "./quickTaskFilters";
import { TASK_STATUSES, type DisplayTaskStatus } from "./taskMeta";

/** A row of a quick-task column page: a task with its last run, busy state and sandbox status. */
export type QuickTaskPageRow = FunctionReturnType<typeof api.agentTasks.listQuickTaskPage>["page"][number];

/** A column's count; `capped` means the server stopped counting, so `count` is a lower bound. */
export type QuickTaskColumnCount = FunctionReturnType<typeof api.agentTasks.countQuickTasks>;

const QUICK_TASK_PAGE_SIZE = 30;
const lastPages = lastResultStore<PaginationResult<QuickTaskPageRow>>();
const lastCounts = lastResultStore<QuickTaskColumnCount>();

function quickTaskColumnArgs(repoIds: readonly Id<"githubRepos">[] | undefined, filters: QuickTaskListFilters) {
  const queryFilters = { ...quickTaskQueryFilters(filters), now: quickTaskQueryNow(filters.timeRange) };
  const shown = new Set<DisplayTaskStatus>(filters.statuses);
  return (status: DisplayTaskStatus) =>
    repoIds === undefined || !shown.has(status) ? null : { ...queryFilters, repoIds: [...repoIds], status };
}

/**
 * The first page and the count of every shown column: what a board shows
 * before any scrolling. A route warms these while the pointer rests on its
 * link, so the board can draw at once.
 */
export function quickTaskFirstQueries(repoIds: readonly Id<"githubRepos">[], filters: QuickTaskListFilters) {
  const argsFor = quickTaskColumnArgs(repoIds, filters);
  return TASK_STATUSES.flatMap((status) => {
    const args = argsFor(status);
    return args === null ? [] : [{ page: pageArgs(args, QUICK_TASK_PAGE_SIZE, null), count: args }];
  });
}

/**
 * The quick-task status columns (web board and list, phone list), paged on
 * the server with the list's search, filters and sort
 * (`agentTasks.listQuickTaskPage`), and each column's count under the same
 * filters (`agentTasks.countQuickTasks`). Hidden statuses load nothing.
 * `tasks` is every loaded row in column order, or undefined until each shown
 * column has its first page; `total` sums the shown columns' counts.
 * Pages and counts fall back to their last results, so a revisit draws the
 * board and its header counts at once.
 */
export function useQuickTaskColumns(repoIds: readonly Id<"githubRepos">[] | undefined, filters: QuickTaskListFilters) {
  const shown = new Set<DisplayTaskStatus>(filters.statuses);
  const argsFor = quickTaskColumnArgs(repoIds, filters);
  const column = usePagedColumns(api.agentTasks.listQuickTaskPage, TASK_STATUSES, argsFor, QUICK_TASK_PAGE_SIZE, lastPages);
  const countQuery = api.agentTasks.countQuickTasks;
  const countName = getFunctionName(countQuery);
  const countArgs = TASK_STATUSES.flatMap((status) => {
    const args = argsFor(status);
    return args === null ? [] : [{ status, args }];
  });
  const countKeys = new Map<string, string>(countArgs.map(({ status, args }) => [status, `${countName}:${JSON.stringify(args)}`]));
  const counts: Record<string, QuickTaskColumnCount | Error | undefined> = useQueries(
    stableRequest(`${countName}:${JSON.stringify(countArgs)}`, () =>
      Object.fromEntries(countArgs.map(({ status, args }) => [status, { query: countQuery, args }])),
    ),
  );
  const count = (status: string): QuickTaskColumnCount | undefined => {
    const key = countKeys.get(status);
    const result = key === undefined ? undefined : lastCounts.read(key, counts[status]);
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

/**
 * A column's size for its header: the server count (or the loaded rows
 * until it arrives) plus `extra` rows the column leads with (the To Do
 * drafts). A capped count stays at `QUICK_TASK_COUNT_CAP` and reads "99+".
 */
export function quickTaskColumnSize(count: QuickTaskColumnCount | undefined, loaded: number, extra: number) {
  const capped = count?.capped === true;
  const total = (count?.count ?? loaded) + extra;
  return { count: capped ? Math.min(total, QUICK_TASK_COUNT_CAP) : total, capped };
}

/** The header text for `quickTaskColumnSize`: "12", or "99+" when capped. */
export function quickTaskCountLabel(size: { count: number; capped: boolean }): string {
  return size.capped ? `${size.count}+` : String(size.count);
}

/** The fields an optimistic update may change on a loaded quick-task row. */
export type QuickTaskPatch = Partial<Pick<QuickTaskPageRow, "status" | "assignedTo" | "tags" | "updatedAt">>;

type RowMove = { before: QuickTaskPageRow; after: QuickTaskPageRow | null };

type ColumnQueryArgs = FunctionArgs<typeof api.agentTasks.countQuickTasks> & { paginationOpts?: PaginationOptions };

function viewKey({ status: _status, paginationOpts: _page, ...filters }: ColumnQueryArgs): string {
  return JSON.stringify(filters);
}

/**
 * Applies an optimistic change to one task in every loaded board page
 * (`listQuickTaskPage`) and column count (`countQuickTasks`), so a drag or a
 * menu action shows at once. `"remove"` drops the task (archive, move to
 * another app). A new status moves the row to the top of its new column's
 * first page, where the default sort (last updated) puts it; the server
 * result then replaces the guess. Pages and counts are matched by their
 * filters, so a filtered view only moves rows it already showed.
 */
export function patchQuickTaskPages(store: OptimisticLocalStore, taskId: string, patch: QuickTaskPatch | "remove") {
  const pageQuery = api.agentTasks.listQuickTaskPage;
  const countQuery = api.agentTasks.countQuickTasks;
  const movesByFilters = new Map<string, Map<string, RowMove>>();
  for (const { args, value } of store.getAllQueries(pageQuery)) {
    if (value === undefined) continue;
    const filterKey = viewKey(args);
    let changed = false;
    const page = value.page.flatMap((row) => {
      if (row._id !== taskId) return [row];
      changed = true;
      const after = patch === "remove" ? null : { ...row, ...patch };
      const moves = movesByFilters.get(filterKey) ?? new Map<string, RowMove>();
      moves.set(row._id, { before: row, after });
      movesByFilters.set(filterKey, moves);
      return after !== null && after.status === args.status ? [after] : [];
    });
    if (changed) store.setQuery(pageQuery, args, { ...value, page });
  }
  for (const { args, value } of store.getAllQueries(pageQuery)) {
    if (value === undefined || args.paginationOpts.cursor !== null) continue;
    const arriving = [...(movesByFilters.get(viewKey(args))?.values() ?? [])].flatMap(({ before, after }) =>
      after !== null && after.status === args.status && before.status !== args.status && !value.page.some((row) => row._id === after._id)
        ? [after]
        : [],
    );
    if (arriving.length > 0) store.setQuery(pageQuery, args, { ...value, page: [...arriving, ...value.page] });
  }
  for (const { args, value } of store.getAllQueries(countQuery)) {
    if (value === undefined) continue;
    let delta = 0;
    for (const { before, after } of movesByFilters.get(viewKey(args))?.values() ?? []) {
      const was = before.status === args.status;
      const is = after !== null && after.status === args.status;
      if (was && !is) delta -= 1;
      if (!was && is) delta += 1;
    }
    if (delta !== 0) store.setQuery(countQuery, args, { ...value, count: Math.max(0, value.count + delta) });
  }
}
