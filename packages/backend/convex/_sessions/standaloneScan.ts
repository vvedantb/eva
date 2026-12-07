import type { PaginationResult } from "convex/server";
import type { Doc } from "../_generated/dataModel";
import { READ_PAGE_SIZE } from "../_shared/readLimits";
import { isStandaloneSession } from "./owner";

export async function takeStandaloneSessions(
  readPage: (
    cursor: string | null,
    numItems: number,
  ) => Promise<PaginationResult<Doc<"sessions">>>,
  take: number,
): Promise<Doc<"sessions">[]> {
  const rows: Doc<"sessions">[] = [];
  if (take <= 0) return rows;
  const numItems = Math.min(READ_PAGE_SIZE, Math.max(take * 2, 50));
  let cursor: string | null = null;
  for (;;) {
    const result: PaginationResult<Doc<"sessions">> = await readPage(
      cursor,
      numItems,
    );
    for (const session of result.page) {
      if (!isStandaloneSession(session)) continue;
      rows.push(session);
      if (rows.length >= take) return rows;
    }
    if (result.isDone) return rows;
    cursor = result.continueCursor;
  }
}
