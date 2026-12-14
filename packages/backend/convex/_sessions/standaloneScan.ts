import type { PaginationResult } from "convex/server";
import type { Doc } from "../_generated/dataModel";
import { takeMatching } from "../_shared/takeMatching";
import { isStandaloneSession } from "./owner";

export async function takeStandaloneSessions(
  readPage: (
    cursor: string | null,
    numItems: number,
  ) => Promise<PaginationResult<Doc<"sessions">>>,
  take: number,
): Promise<Doc<"sessions">[]> {
  return await takeMatching(readPage, isStandaloneSession, take);
}
