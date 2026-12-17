import type { PaginationResult } from "convex/server";
import { READ_PAGE_SIZE } from "./readLimits";

/**
 * The first `take` rows that `keep` accepts, read page by page in index
 * order, so rows it skips do not eat the budget.
 */
export async function takeMatching<T>(
  readPage: (cursor: string | null, numItems: number) => Promise<PaginationResult<T>>,
  keep: (row: T) => boolean,
  take: number,
): Promise<T[]> {
  const rows: T[] = [];
  if (take <= 0) return rows;
  const numItems = Math.min(READ_PAGE_SIZE, Math.max(take * 2, 50));
  let cursor: string | null = null;
  for (;;) {
    const result: PaginationResult<T> = await readPage(cursor, numItems);
    for (const row of result.page) {
      if (!keep(row)) continue;
      rows.push(row);
      if (rows.length >= take) return rows;
    }
    if (result.isDone) return rows;
    cursor = result.continueCursor;
  }
}
