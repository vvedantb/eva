import { api } from "@eva/backend";
import type { FunctionReturnType, PaginationResult } from "convex/server";
import { lastResultStore, usePagedColumns, type PagedColumn } from "./pagedColumns";

/** A row of the Sessions list's Finished group (`sessions.listFinished`). */
export type FinishedSessionRow = FunctionReturnType<typeof api.sessions.listFinished>["page"][number];

const FINISHED_PAGE_SIZE = 20;
const FINISHED_COLUMN = ["finished"] as const;
const lastPages = lastResultStore<PaginationResult<FinishedSessionRow>>();

/**
 * The Sessions list's Finished group, web and phone: finished sessions and
 * quick tasks across every app, most recently finished first, a page at a
 * time. `null` loads nothing (the group is folded); `onlyMine` matches the
 * list's "Show all sessions" option.
 */
export function useFinishedSessions(onlyMine: boolean | null): PagedColumn<FinishedSessionRow> {
  return usePagedColumns(
    api.sessions.listFinished,
    FINISHED_COLUMN,
    () => (onlyMine === null ? null : { onlyMine }),
    FINISHED_PAGE_SIZE,
    lastPages,
  )("finished");
}
