import { api, type Id } from "@eva/backend";
import type { OptimisticLocalStore } from "convex/browser";
import { useQueries } from "convex-helpers/react/cache/hooks";
import { getFunctionName, type FunctionArgs, type FunctionReturnType, type PaginationOptions, type PaginationResult } from "convex/server";
import { lastResultStore, pageArgs, stableRequest, usePagedColumns } from "./pagedColumns";
import { QUICK_TASK_COUNT_CAP, quickTaskQueryFilters, quickTaskQueryNow, type QuickTaskListFilters } from "./quickTaskFilters";
import { BOARD_COLUMNS, boardColumn, type BoardColumn } from "./taskMeta";

export type QuickTaskPageRow = FunctionReturnType<typeof api.sessions.listBoardPage>["page"][number];

export type QuickTaskColumnCount = FunctionReturnType<typeof api.sessions.countBoard>;

const QUICK_TASK_PAGE_SIZE = 30;
const FIRST_BOARD_CARDS = 12;
const lastPages = lastResultStore<PaginationResult<QuickTaskPageRow>>();
const lastCounts = lastResultStore<QuickTaskColumnCount>();

function shownColumns(filters: QuickTaskListFilters): ReadonlySet<BoardColumn> {
  return new Set<BoardColumn>(filters.show === "projects" ? [] : filters.statuses);
}

function firstPageSize(column: BoardColumn, filters: QuickTaskListFilters) {
  if (column === "todo" || column === "in_review") return QUICK_TASK_PAGE_SIZE;
  const indexed = filters.sortField === "updated" || filters.sortField === "created" || filters.sortField === "status";
  const unfiltered = !filters.q.trim() && filters.user === "all" && filters.tags.length === 0 && filters.timeRange === "all";
  return indexed && unfiltered ? FIRST_BOARD_CARDS : QUICK_TASK_PAGE_SIZE;
}

function quickTaskColumnArgs(repoIds: readonly Id<"githubRepos">[] | undefined, filters: QuickTaskListFilters) {
  const queryFilters = { ...quickTaskQueryFilters(filters), now: quickTaskQueryNow(filters.timeRange) };
  const shown = shownColumns(filters);
  return (status: BoardColumn) =>
    repoIds === undefined || !shown.has(status) ? null : { ...queryFilters, repoIds: [...repoIds], column: status };
}

export function quickTaskFirstQueries(repoIds: readonly Id<"githubRepos">[], filters: QuickTaskListFilters) {
  const argsFor = quickTaskColumnArgs(repoIds, filters);
  return BOARD_COLUMNS.flatMap((status) => {
    const args = argsFor(status);
    return args === null ? [] : [pageArgs(args, firstPageSize(status, filters), null)];
  });
}

export function useQuickTaskColumns(repoIds: readonly Id<"githubRepos">[] | undefined, filters: QuickTaskListFilters) {
  const shown = shownColumns(filters);
  const argsFor = quickTaskColumnArgs(repoIds, filters);
  const column = usePagedColumns(
    api.sessions.listBoardPage, BOARD_COLUMNS, argsFor, QUICK_TASK_PAGE_SIZE, lastPages,
    status => firstPageSize(status, filters),
  );
  const countQuery = api.sessions.countBoard;
  const countName = getFunctionName(countQuery);
  const countArgs = BOARD_COLUMNS.flatMap((status) => {
    const args = argsFor(status);
    const { status: phase, rows } = column(status);
    const loadedRowsSettleCount = phase === "done" || rows.length > QUICK_TASK_COUNT_CAP;
    if (!args || phase === "loading" || loadedRowsSettleCount) return [];
    return [{ status, args }];
  });
  const countKeys = new Map<string, string>(countArgs.map(({ status, args }) => [status, `${countName}:${JSON.stringify(args)}`]));
  const counts: Record<string, QuickTaskColumnCount | Error | undefined> = useQueries(
    stableRequest(`${countName}:${JSON.stringify(countArgs)}`, () =>
      Object.fromEntries(countArgs.map(({ status, args }) => [status, { query: countQuery, args }])),
    ),
  );
  const count = (status: string): QuickTaskColumnCount | undefined => {
    const { status: phase, rows } = column(status);
    if (rows.length > QUICK_TASK_COUNT_CAP) return { count: QUICK_TASK_COUNT_CAP, capped: true };
    if (phase === "done") return { count: rows.length, capped: false };
    const key = countKeys.get(status);
    const result = key === undefined ? undefined : lastCounts.read(key, counts[status]);
    return result instanceof Error ? undefined : result;
  };
  const shownStatuses = BOARD_COLUMNS.filter((status) => shown.has(status));
  const loading = repoIds === undefined || shownStatuses.some((status) => column(status).status === "loading");
  return {
    column,
    count,
    tasks: loading ? undefined : shownStatuses.flatMap((status) => column(status).rows),
    total: shownStatuses.reduce((sum, status) => sum + (count(status)?.count ?? column(status).rows.length), 0),
  };
}

export type QuickTaskColumns = ReturnType<typeof useQuickTaskColumns>;

export function quickTaskColumnSize(count: QuickTaskColumnCount | undefined, loaded: number, extra: number) {
  const capped = count?.capped === true;
  const total = (count?.count ?? loaded) + extra;
  return { count: capped ? Math.min(total, QUICK_TASK_COUNT_CAP) : total, capped };
}

export function quickTaskCountLabel(size: { count: number; capped: boolean }): string {
  return size.capped ? `${size.count}+` : String(size.count);
}

export type QuickTaskPatch = Partial<Pick<QuickTaskPageRow, "workStatus" | "review" | "tags" | "updatedAt">>;

type RowMove = { before: QuickTaskPageRow; after: QuickTaskPageRow | null };

type ColumnQueryArgs = FunctionArgs<typeof api.sessions.countBoard> & { paginationOpts?: PaginationOptions };

function viewKey({ column: _column, paginationOpts: _page, ...filters }: ColumnQueryArgs): string {
  return JSON.stringify(filters);
}

export function patchQuickTaskPages(store: OptimisticLocalStore, sessionId: string, patch: QuickTaskPatch | "remove") {
  const pageQuery = api.sessions.listBoardPage;
  const countQuery = api.sessions.countBoard;
  const movesByFilters = new Map<string, Map<string, RowMove>>();
  for (const { args, value } of store.getAllQueries(pageQuery)) {
    if (value === undefined) continue;
    const filterKey = viewKey(args);
    let changed = false;
    const page = value.page.flatMap((row) => {
      if (row._id !== sessionId) return [row];
      changed = true;
      const after = patch === "remove" ? null : { ...row, ...patch };
      const moves = movesByFilters.get(filterKey) ?? new Map<string, RowMove>();
      moves.set(row._id, { before: row, after });
      movesByFilters.set(filterKey, moves);
      return after !== null && boardColumn(after) === args.column ? [after] : [];
    });
    if (changed) store.setQuery(pageQuery, args, { ...value, page });
  }
  for (const { args, value } of store.getAllQueries(pageQuery)) {
    if (value === undefined || args.paginationOpts.cursor !== null) continue;
    const arriving = [...(movesByFilters.get(viewKey(args))?.values() ?? [])].flatMap(({ before, after }) =>
      after !== null && boardColumn(after) === args.column && boardColumn(before) !== args.column && !value.page.some((row) => row._id === after._id)
        ? [after]
        : [],
    );
    if (arriving.length > 0) store.setQuery(pageQuery, args, { ...value, page: [...arriving, ...value.page] });
  }
  for (const { args, value } of store.getAllQueries(countQuery)) {
    if (value === undefined) continue;
    let delta = 0;
    for (const { before, after } of movesByFilters.get(viewKey(args))?.values() ?? []) {
      const was = boardColumn(before) === args.column;
      const is = after !== null && boardColumn(after) === args.column;
      if (was && !is) delta -= 1;
      if (!was && is) delta += 1;
    }
    if (delta !== 0) store.setQuery(countQuery, args, { ...value, count: Math.max(0, value.count + delta) });
  }
}
