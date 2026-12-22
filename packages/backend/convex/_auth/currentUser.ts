import { createClerkUserAuth } from "@vvedantb/server";
import type { QueryCtx, MutationCtx } from "../_generated/server";
import type { DataModel, Id } from "../_generated/dataModel";

export const userAuth = createClerkUserAuth<DataModel>()({
  table: "users",
  index: "by_clerk_id",
  field: "clerkId",
});

export async function getCurrentUserId(
  ctx: QueryCtx | MutationCtx,
): Promise<Id<"users"> | null> {
  return userAuth.getCurrentUserId(ctx);
}

export async function requireCurrentUserId(
  ctx: QueryCtx | MutationCtx,
): Promise<Id<"users">> {
  return userAuth.requireCurrentUserId(ctx);
}
