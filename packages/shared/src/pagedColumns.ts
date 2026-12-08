import { useState } from "react";
import type { PaginatedQueryArgs, PaginatedQueryItem, PaginatedQueryReference, RequestForQueries } from "convex/react";
import { useQueries } from "convex-helpers/react/cache/hooks";
import { getFunctionName, type PaginationResult } from "convex/server";
import type { Value } from "convex/values";
import type { LastResults } from "./lastResults";

export { clearLastResults, lastResultStore, type LastResults } from "./lastResults";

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
 * One page's query args. Convex keys a subscription by its args, key order
 * included, so everything that subscribes to or warms a page builds them
 * here (`usePagedColumns`, route prefetch).
 */
export function pageArgs<Args extends Record<string, Value>>(args: Args, pageSize: number, cursor: string | null, endCursor?: string) {
  const paginationOpts = endCursor === undefined ? { numItems: pageSize, cursor } : { numItems: pageSize, cursor, endCursor };
  return { ...args, paginationOpts };
}

/**
 * Cursor pagination for several columns of one paged query (a board's status
 * columns), each with its own args; `null` args skip a column. A new page pins
 * the previous one's end (`endCursor`), so pages keep tiling the list while
 * rows move. Args that change start the column over. A column whose loaded
 * rows are fewer than a page (a sparse filter ended its read early) asks for
 * the next page on its own. Pinning gives a loaded page new args, so until
 * the pinned read arrives the page keeps its last result instead of going
 * back to loading (which would blank the board and replay its entry motion).
 * Last results live in the caller's `lastPages` store and outlive the
 * component, so a page revisited after its subscription expired draws its
 * last rows at once and the live read replaces them. A column whose last
 * page is such a stale result does not load more, so a stale cursor never
 * pins live pages.
 */
export function usePagedColumns<Query extends PaginatedQueryReference, Column extends string>(
  query: Query,
  columns: readonly Column[],
  argsFor: (column: Column) => (PaginatedQueryArgs<Query> & Record<string, Value>) | null,
  pageSize: number,
  lastPages: LastResults<PaginationResult<PaginatedQueryItem<Query>>>,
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
        entries[`${plan.column}:${i}`] = {
          query,
          args: pageArgs(plan.args, pageSize, i === 0 ? null : plan.ends[i - 1], plan.ends[i]),
        };
      }
    }
    return entries;
  });
  const results: Record<string, PaginationResult<PaginatedQueryItem<Query>> | Error | undefined> = useQueries(request);

  const byColumn = new Map<string, PagedColumn<PaginatedQueryItem<Query>>>();
  const growing: Array<{ column: Column; pages: ColumnPages }> = [];
  for (const plan of plans) {
    const pageCount = plan.args === null ? 0 : plan.ends.length + 1;
    const pages = Array.from({ length: pageCount }, (_, i) => {
      const fresh = results[`${plan.column}:${i}`];
      return { page: lastPages.read(`${name}:${plan.column}:${plan.argsKey}:${i}`, fresh), fresh: fresh !== undefined };
    });
    const rows: Array<PaginatedQueryItem<Query>> = [];
    let last: PaginationResult<PaginatedQueryItem<Query>> | undefined;
    let lastFresh = false;
    for (const { page, fresh } of pages) {
      if (page instanceof Error) throw page;
      if (page === undefined) break;
      rows.push(...page.page);
      last = page;
      lastFresh = fresh;
    }
    const lastLoaded = last !== undefined && pages.at(-1)?.page === last;
    const status: PagedColumn<PaginatedQueryItem<Query>>["status"] =
      plan.args === null ? "done" : pages[0]?.page === undefined ? "loading" : !lastLoaded ? "loadingMore" : last?.isDone === true ? "done" : "canLoadMore";
    const next =
      status === "canLoadMore" && last !== undefined && lastFresh
        ? { argsKey: plan.argsKey, ends: [...plan.ends, last.continueCursor] }
        : null;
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
