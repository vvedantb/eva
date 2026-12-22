import { paginator } from "convex-helpers/server/pagination";
import type { PaginationResult } from "convex/server";
import type { DatabaseReader } from "../_generated/server";
import schema from "../schema";

export const SMALL_SET_LIMIT = 200;
export const LIST_LIMIT = 1000;
export const WIDE_LIMIT = 4000;
export const READ_PAGE_SIZE = 500;

export function pagedReader(db: DatabaseReader) {
  return paginator(db, schema);
}

export async function readAllPages<T>(
  readPage: (cursor: string | null) => Promise<PaginationResult<T>>,
): Promise<T[]> {
  const rows: T[] = [];
  let cursor: string | null = null;
  for (;;) {
    const result: PaginationResult<T> = await readPage(cursor);
    rows.push(...result.page);
    if (result.isDone) return rows;
    cursor = result.continueCursor;
  }
}
