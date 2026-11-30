import { useState } from "react";
import { useQueries, type PaginatedQueryArgs, type PaginatedQueryItem, type PaginatedQueryReference, type RequestForQueries } from "convex/react";
import { getFunctionName, type PaginationResult } from "convex/server";
import type { Value } from "convex/values";

/** One column's loaded rows, its load state, and the call that asks for the next page. */
export type PagedColumn<Row> = {
  rows: Row[];
  status: "loading" | "canLoadMore" | "loadingMore" | "done";
  loadMore: () => void;
};

const MAX_CACHED_REQUESTS = 100;
const requests = new Map<string, RequestForQueries>();

/**
 * The same request object for the same key, so `useQueries` keeps its
 * subscriptions across renders (it resubscribes when the object changes).
 */
export function stableRequest(key: string, build: () => RequestForQueries): RequestForQueries {
  const cached = requests.get(key);
  if (cached) return cached;
  const request = build();
  requests.set(key, request);
  if (requests.size > MAX_CACHED_REQUESTS) {
    const oldest = requests.keys().next();
    if (!oldest.done) requests.delete(oldest.value);
  }
  return request;
}

type ColumnPages = { argsKey: string; ends: string[] };

/**
 * Cursor pagination for several columns of one paged query (a board's status
 * columns), each with its own args; `null` args skip a column. A new page pins
 * the previous one's end (`endCursor`), so pages keep tiling the list while
 * rows move. Args that change start the column over. A column whose loaded
 * rows are fewer than a page (a sparse filter ended its read early) asks for
 * the next page on its own.
 */
export function usePagedColumns<Query extends PaginatedQueryReference, Column extends string>(
  query: Query,
  columns: readonly Column[],
  argsFor: (column: Column) => (PaginatedQueryArgs<Query> & Record<string, Value>) | null,
  pageSize: number,
): (column: string) => PagedColumn<PaginatedQueryItem<Query>> {
  const [pagesByColumn, setPagesByColumn] = useState<Partial<Record<Column, ColumnPages>>>({});
  const plans = columns.map((column) => {
    const args = argsFor(column);
    const argsKey = args === null ? "" : JSON.stringify(args);
    const saved = pagesByColumn[column];
    const ends = saved !== undefined && saved.argsKey === argsKey ? saved.ends : [];
    return { column, args, argsKey, ends };
  });
  const name = getFunctionName(query);
  const request = stableRequest(`${name}:${JSON.stringify(plans.map((plan) => [plan.column, plan.argsKey, plan.ends]))}`, () => {
    const entries: RequestForQueries = {};
    for (const plan of plans) {
      if (plan.args === null) continue;
      for (let i = 0; i <= plan.ends.length; i++) {
        const end = plan.ends[i];
        const paginationOpts: Record<string, Value> = {
          numItems: pageSize,
          cursor: i === 0 ? null : plan.ends[i - 1],
        };
        if (end !== undefined) paginationOpts.endCursor = end;
        entries[`${plan.column}:${i}`] = { query, args: { ...plan.args, paginationOpts } };
      }
    }
    return entries;
  });
  const results: Record<string, PaginationResult<PaginatedQueryItem<Query>> | Error | undefined> = useQueries(request);

  const byColumn = new Map<string, PagedColumn<PaginatedQueryItem<Query>>>();
  const growing: Array<{ column: Column; pages: ColumnPages }> = [];
  for (const plan of plans) {
    const pages = plan.args === null ? [] : plan.ends.map((_, i) => results[`${plan.column}:${i}`]).concat(results[`${plan.column}:${plan.ends.length}`]);
    const rows: Array<PaginatedQueryItem<Query>> = [];
    let last: PaginationResult<PaginatedQueryItem<Query>> | undefined;
    for (const page of pages) {
      if (page instanceof Error) throw page;
      if (page === undefined) break;
      rows.push(...page.page);
      last = page;
    }
    const lastLoaded = last !== undefined && pages[pages.length - 1] === last;
    const status: PagedColumn<PaginatedQueryItem<Query>>["status"] =
      plan.args === null ? "done" : pages[0] === undefined ? "loading" : !lastLoaded ? "loadingMore" : last?.isDone === true ? "done" : "canLoadMore";
    const next =
      status === "canLoadMore" && last !== undefined ? { argsKey: plan.argsKey, ends: [...plan.ends, last.continueCursor] } : null;
    if (next !== null && rows.length < pageSize) growing.push({ column: plan.column, pages: next });
    byColumn.set(plan.column, {
      rows,
      status,
      loadMore: () => {
        if (next !== null) setPagesByColumn((prev) => ({ ...prev, [plan.column]: next }));
      },
    });
  }
  if (growing.length > 0) {
    setPagesByColumn((prev) => {
      const patched = { ...prev };
      for (const { column, pages } of growing) patched[column] = pages;
      return patched;
    });
  }

  return (column) => byColumn.get(column) ?? { rows: [], status: "done", loadMore: () => {} };
}
