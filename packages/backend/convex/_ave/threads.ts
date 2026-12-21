import { v } from "convex/values";
import type { GenericDatabaseReader } from "convex/server";
import type { DataModel, Doc, Id } from "../_generated/dataModel";
import { internalQuery, type MutationCtx } from "../_generated/server";

export async function findLiveThread(
  db: GenericDatabaseReader<DataModel>,
  userId: Id<"users">,
): Promise<Doc<"aveThreads"> | null> {
  return await db
    .query("aveThreads")
    .withIndex("by_user_and_archived", (q) =>
      q.eq("userId", userId).eq("archivedAt", undefined),
    )
    .first();
}

export async function getOrCreateLiveThread(
  ctx: MutationCtx,
  userId: Id<"users">,
): Promise<Doc<"aveThreads">> {
  const existing = await findLiveThread(ctx.db, userId);
  if (existing) return existing;
  const threadId = await ctx.db.insert("aveThreads", {
    userId,
    updatedAt: Date.now(),
  });
  const created = await ctx.db.get(threadId);
  if (!created) throw new Error("Manager Ave thread was not created");
  return created;
}

export async function assertOwnAveThread(
  db: GenericDatabaseReader<DataModel>,
  threadId: Id<"aveThreads"> | undefined,
  userId: Id<"users">,
): Promise<Id<"aveThreads"> | undefined> {
  if (threadId === undefined) return undefined;
  const thread = await db.get(threadId);
  if (!thread) throw new Error("Manager Ave thread not found");
  if (thread.userId !== userId) throw new Error("Not authorized");
  if (thread.archivedAt !== undefined) {
    throw new Error("Manager Ave thread was reset");
  }
  return threadId;
}

export const getLiveThreadIdForUser = internalQuery({
  args: { userId: v.string() },
  returns: v.union(v.id("aveThreads"), v.null()),
  handler: async (ctx, args) => {
    const userId = ctx.db.normalizeId("users", args.userId);
    if (!userId) return null;
    return (await findLiveThread(ctx.db, userId))?._id ?? null;
  },
});
