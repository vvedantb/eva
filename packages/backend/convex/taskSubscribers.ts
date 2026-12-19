import { v, type Infer } from "convex/values";
import type { MutationCtx } from "./_generated/server";
import type { Id } from "./_generated/dataModel";
import { loadWorkSession } from "./_sessions/record";
import { notifyUsers } from "./notifications";
import { authQuery, authMutation, getTaskWithAccess, hasTaskAccess } from "./functions";
import {
  LIST_LIMIT,
  READ_PAGE_SIZE,
  pagedReader,
  readAllPages,
} from "./_shared/readLimits";
import {
  taskSubscriberFields,
  type notificationTypeValidator,
} from "./validators";

const taskSubscriberDocValidator = v.object({
  _id: v.id("taskSubscribers"),
  _creationTime: v.number(),
  ...taskSubscriberFields,
});

/**
 * Auto-subscribes a user to a work session (creating it, being assigned). No-op if a
 * row already exists — crucially, a `subscribed: false` row (explicit opt-out)
 * is left untouched so unsubscribes are sticky. Only the absence of a row
 * results in a new subscription.
 */
export async function ensureSubscribed(
  ctx: MutationCtx,
  sessionId: Id<"sessions">,
  userId: Id<"users">,
): Promise<void> {
  const existing = await ctx.db
    .query("taskSubscribers")
    .withIndex("by_session_and_user", (q) =>
      q.eq("sessionId", sessionId).eq("userId", userId),
    )
    .first();
  if (existing) return;
  const now = Date.now();
  await ctx.db.insert("taskSubscribers", {
    sessionId,
    userId,
    subscribed: true,
    createdAt: now,
    updatedAt: now,
  });
}

/**
 * Fans a notification out to every active subscriber of a work session, skipping the
 * actor who triggered the event and anyone already notified by a higher-signal
 * path (e.g. a mention). Returns the running set of notified user IDs so callers
 * can chain it with their own dedup set.
 */
export async function notifySubscribers(
  ctx: MutationCtx,
  params: {
    sessionId: Id<"sessions">;
    type: Infer<typeof notificationTypeValidator>;
    title: string;
    message?: string;
    repoId?: Id<"githubRepos">;
    projectId?: Id<"projects">;
    actorId?: Id<"users">;
    alreadyNotified?: Set<string>;
  },
): Promise<Set<string>> {
  const subscribers = await readAllPages((cursor) =>
    pagedReader(ctx.db)
      .query("taskSubscribers")
      .withIndex("by_session", (q) => q.eq("sessionId", params.sessionId))
      .paginate({ cursor, numItems: READ_PAGE_SIZE }),
  );
  return notifyUsers(
    ctx,
    subscribers.filter((sub) => sub.subscribed).map((sub) => sub.userId),
    {
      type: params.type,
      title: params.title,
      message: params.message,
      repoId: params.repoId,
      projectId: params.projectId,
      sessionId: params.sessionId,
    },
    { actorId: params.actorId, alreadyNotified: params.alreadyNotified },
  );
}

export const listByTask = authQuery({
  args: { sessionId: v.id("sessions") },
  returns: v.array(taskSubscriberDocValidator),
  handler: async (ctx, args) => {
    const session = await loadWorkSession(ctx.db, args.sessionId);
    if (!session || !(await hasTaskAccess(ctx.db, session, ctx.userId))) return [];
    const subscribers = await ctx.db
      .query("taskSubscribers")
      .withIndex("by_session", (q) => q.eq("sessionId", args.sessionId))
      .take(LIST_LIMIT);
    return subscribers.filter((sub) => sub.subscribed);
  },
});

/**
 * Subscribes or unsubscribes a user to a work session. Omitting `userId` targets the
 * current user (the self toggle); passing one lets a member add or remove a
 * teammate. Setting `subscribed: false` writes a sticky opt-out tombstone.
 */
export const setSubscription = authMutation({
  args: {
    sessionId: v.id("sessions"),
    userId: v.optional(v.id("users")),
    subscribed: v.boolean(),
  },
  returns: v.null(),
  handler: async (ctx, args) => {
    const task = await getTaskWithAccess(ctx.db, args.sessionId, ctx.userId);
    const targetUserId = args.userId ?? ctx.userId;
    if (
      args.subscribed &&
      targetUserId !== ctx.userId &&
      !(await hasTaskAccess(ctx.db, task, targetUserId))
    )
      throw new Error("That user cannot access this task");
    const existing = await ctx.db
      .query("taskSubscribers")
      .withIndex("by_session_and_user", (q) =>
        q.eq("sessionId", args.sessionId).eq("userId", targetUserId),
      )
      .first();
    const now = Date.now();
    if (existing) {
      await ctx.db.patch(existing._id, {
        subscribed: args.subscribed,
        updatedAt: now,
      });
    } else {
      await ctx.db.insert("taskSubscribers", {
        sessionId: args.sessionId,
        userId: targetUserId,
        subscribed: args.subscribed,
        createdAt: now,
        updatedAt: now,
      });
    }
    return null;
  },
});
