import { v, type Infer } from "convex/values";
import type { Doc, Id } from "./_generated/dataModel";
import { internalMutation, type QueryCtx } from "./_generated/server";
import { assertMessageParentAccess, authMutation, authQuery } from "./functions";
import {
  feedbackChatFields,
  feedbackSentimentValidator,
  messageFields,
} from "./validators";
import { latestChatMessageId, resolveChatParent } from "./_chat/chatParent";
import {
  chatEntityKindValidator,
  feedbackAuthorValidator,
} from "./_validators/enums";
import {
  READ_PAGE_SIZE,
  SMALL_SET_LIMIT,
  WIDE_LIMIT,
  pagedReader,
  readAllPages,
} from "./_shared/readLimits";
import {
  callerCanSeeChatSource,
  chatSourceArgFromFields,
  chatSourceFieldsForEntityId,
  chatSourceObjectValidator,
  repoFromCache,
  repoIdForSource,
  resolveChatSource,
  type RepoCache,
} from "./_chatSource/helpers";

/** Longest comment kept; feedback is a short note, not a report. */
export const FEEDBACK_COMMENT_MAX = 2_000;
const FEEDBACK_SCAN_LIMIT = 500;

/** Most `submit_feedback` rows one user can send from outside Eva per rolling day. */
export const EXTERNAL_FEEDBACK_DAILY_LIMIT = 20;
const DAY_MS = 24 * 60 * 60 * 1000;

const feedbackChatRowValidator = v.object({
  _id: v.id("feedback"),
  _creationTime: v.number(),
  ...feedbackChatFields,
});

type FeedbackRow = Doc<"feedback">;
type ChatFeedbackRow = Extract<FeedbackRow, { origin?: "chat" }>;

function isChatFeedback(row: FeedbackRow): row is ChatFeedbackRow {
  return row.origin !== "external";
}

async function isAppAdmin(
  db: QueryCtx["db"],
  userId: Id<"users">,
): Promise<boolean> {
  return (await db.get(userId))?.isAdmin === true;
}

function cleanComment(comment: string | undefined): string | undefined {
  const trimmed = comment?.trim();
  if (!trimmed) return undefined;
  return trimmed.slice(0, FEEDBACK_COMMENT_MAX);
}

/** Every feedback row in one chat, for the transcript to place under its turn. */
export const listForChat = authQuery({
  args: { parentId: messageFields.parentId },
  returns: v.array(feedbackChatRowValidator),
  handler: async (ctx, args) => {
    await assertMessageParentAccess(ctx.db, args.parentId, ctx.userId);
    const rows = await ctx.db
      .query("feedback")
      .withIndex("by_parent", (q) => q.eq("parentId", args.parentId))
      .take(WIDE_LIMIT);
    return rows.filter(isChatFeedback);
  },
});

/**
 * Sets, changes or clears the caller's thumbs on one assistant turn. One row
 * per user per turn: a second click updates it, `sentiment: null` deletes it.
 * `comment` is left as it is when omitted; an empty string clears it.
 */
export const rateTurn = authMutation({
  args: {
    messageId: v.string(),
    sentiment: v.union(feedbackSentimentValidator, v.null()),
    comment: v.optional(v.string()),
  },
  returns: v.null(),
  handler: async (ctx, args) => {
    const messageId = ctx.db.normalizeId("messages", args.messageId);
    const message = messageId ? await ctx.db.get(messageId) : null;
    if (!messageId || !message || message.role !== "assistant") {
      throw new Error("Only an Eva reply can take feedback.");
    }
    await assertMessageParentAccess(ctx.db, message.parentId, ctx.userId);
    const rows = await ctx.db
      .query("feedback")
      .withIndex("by_message_and_user", (q) =>
        q.eq("messageId", messageId).eq("userId", ctx.userId),
      )
      .take(SMALL_SET_LIMIT);
    const existing = rows.find(
      (row) => isChatFeedback(row) && row.author === "user",
    );

    if (args.sentiment === null) {
      if (existing) await ctx.db.delete(existing._id);
      return null;
    }
    const comment =
      args.comment === undefined ? existing?.comment : cleanComment(args.comment);
    if (existing) {
      await ctx.db.patch(existing._id, { sentiment: args.sentiment, comment });
      return null;
    }
    const source = await chatSourceFieldsForEntityId(
      ctx.db,
      String(message.parentId),
    );
    const repoId = source ? await repoIdForSource(ctx.db, source) : undefined;
    await ctx.db.insert("feedback", {
      ...source,
      parentId: message.parentId,
      ...(repoId ? { repoId } : {}),
      messageId,
      userId: ctx.userId,
      author: "user",
      sentiment: args.sentiment,
      ...(comment ? { comment } : {}),
      createdAt: Date.now(),
    });
    return null;
  },
});

/**
 * Sets, changes or clears the caller's thumbs on their recap of a chat, as
 * `rateTurn` does for a turn. One row per user per recap; it outlives the
 * recap row, so the Feedback page keeps it after Dismiss.
 */
export const rateRecap = authMutation({
  args: {
    recapId: v.id("chatRecaps"),
    sentiment: v.union(feedbackSentimentValidator, v.null()),
    comment: v.optional(v.string()),
  },
  returns: v.null(),
  handler: async (ctx, args) => {
    const recap = await ctx.db.get(args.recapId);
    if (!recap || recap.userId !== ctx.userId) {
      throw new Error("Only your own recap can take feedback.");
    }
    await assertMessageParentAccess(ctx.db, recap.parentId, ctx.userId);
    const rows = await readAllPages((cursor) =>
      pagedReader(ctx.db)
        .query("feedback")
        .withIndex("by_parent", (q) => q.eq("parentId", recap.parentId))
        .paginate({ cursor, numItems: READ_PAGE_SIZE }),
    );
    const existing = rows
      .filter(isChatFeedback)
      .find((row) => row.recapId === recap._id && row.userId === ctx.userId);

    if (args.sentiment === null) {
      if (existing) await ctx.db.delete(existing._id);
      return null;
    }
    const comment =
      args.comment === undefined ? existing?.comment : cleanComment(args.comment);
    if (existing) {
      await ctx.db.patch(existing._id, { sentiment: args.sentiment, comment });
      return null;
    }
    const source = await chatSourceFieldsForEntityId(
      ctx.db,
      String(recap.parentId),
    );
    const repoId = source ? await repoIdForSource(ctx.db, source) : undefined;
    await ctx.db.insert("feedback", {
      ...source,
      parentId: recap.parentId,
      ...(repoId ? { repoId } : {}),
      recapId: recap._id,
      userId: ctx.userId,
      author: "user",
      sentiment: args.sentiment,
      ...(comment ? { comment } : {}),
      createdAt: Date.now(),
    });
    return null;
  },
});

/**
 * Deletes one row. A user's thumbs can only be removed by that user; an
 * agent's report by anyone who can open the chat, since it is about them.
 * A report from outside Eva only by its sender or an Eva admin.
 */
export const remove = authMutation({
  args: { feedbackId: v.id("feedback") },
  returns: v.null(),
  handler: async (ctx, args) => {
    const row = await ctx.db.get(args.feedbackId);
    if (!row) return null;
    if (!isChatFeedback(row)) {
      if (
        row.userId !== ctx.userId &&
        !(await isAppAdmin(ctx.db, ctx.userId))
      ) {
        throw new Error("Only the sender or an Eva admin can remove this.");
      }
      await ctx.db.delete(row._id);
      return null;
    }
    await assertMessageParentAccess(ctx.db, row.parentId, ctx.userId);
    if (row.author === "user" && row.userId !== ctx.userId) {
      throw new Error("Only the person who rated a turn can remove it.");
    }
    await ctx.db.delete(row._id);
    return null;
  },
});

/**
 * Stores an agent's report. Called by the `submit_feedback` MCP tool, which
 * has already checked the sandbox token, so this stays internal. Anchored to
 * the newest message in the chat — during a turn, the reply being written.
 */
export const createFromAgent = internalMutation({
  args: {
    entityKind: chatEntityKindValidator,
    entityId: v.string(),
    userId: v.string(),
    sentiment: feedbackSentimentValidator,
    comment: v.string(),
  },
  returns: v.union(v.id("feedback"), v.null()),
  handler: async (ctx, args): Promise<Id<"feedback"> | null> => {
    const parentId = await resolveChatParent(
      ctx.db,
      args.entityKind,
      args.entityId,
    );
    const userId = ctx.db.normalizeId("users", args.userId);
    if (!parentId || !userId) return null;
    const messageId = await latestChatMessageId(ctx.db, parentId);
    const source = await chatSourceFieldsForEntityId(ctx.db, String(parentId));
    const repoId = source ? await repoIdForSource(ctx.db, source) : undefined;
    const comment = cleanComment(args.comment);
    return await ctx.db.insert("feedback", {
      ...source,
      parentId,
      ...(repoId ? { repoId } : {}),
      ...(messageId ? { messageId } : {}),
      userId,
      author: "agent",
      sentiment: args.sentiment,
      ...(comment ? { comment } : {}),
      createdAt: Date.now(),
    });
  },
});

const externalFeedbackResultValidator = v.union(
  v.object({ status: v.literal("created"), feedbackId: v.id("feedback") }),
  v.object({ status: v.literal("rate_limited") }),
);

/**
 * Stores a report an agent sent through the Eva MCP with no Eva chat (Claude
 * Code, Cursor). The tool has already resolved `repoId` to a repo the caller
 * can reach. At most `EXTERNAL_FEEDBACK_DAILY_LIMIT` per user per rolling day.
 */
export const createExternalFromAgent = internalMutation({
  args: {
    userId: v.string(),
    repoId: v.optional(v.string()),
    client: v.optional(v.string()),
    sentiment: feedbackSentimentValidator,
    comment: v.string(),
  },
  returns: externalFeedbackResultValidator,
  handler: async (
    ctx,
    args,
  ): Promise<Infer<typeof externalFeedbackResultValidator>> => {
    const userId = ctx.db.normalizeId("users", args.userId);
    if (!userId) throw new Error(`Unknown user ${args.userId}.`);
    const repoId =
      args.repoId === undefined
        ? null
        : ctx.db.normalizeId("githubRepos", args.repoId);
    const now = Date.now();
    const recent = await ctx.db
      .query("feedback")
      .withIndex("by_origin_user_and_created", (q) =>
        q
          .eq("origin", "external")
          .eq("userId", userId)
          .gt("createdAt", now - DAY_MS),
      )
      .take(EXTERNAL_FEEDBACK_DAILY_LIMIT);
    if (recent.length >= EXTERNAL_FEEDBACK_DAILY_LIMIT) {
      return { status: "rate_limited" };
    }
    const comment = cleanComment(args.comment);
    const feedbackId = await ctx.db.insert("feedback", {
      origin: "external",
      author: "agent",
      userId,
      ...(repoId ? { repoId } : {}),
      ...(args.client ? { client: args.client } : {}),
      sentiment: args.sentiment,
      ...(comment ? { comment } : {}),
      createdAt: now,
    });
    return { status: "created", feedbackId };
  },
});

const feedbackListSourceValidator = v.union(
  chatSourceObjectValidator,
  v.object({
    kind: v.literal("external"),
    repoFullName: v.optional(v.string()),
    client: v.optional(v.string()),
  }),
);

const feedbackListRowValidator = v.object({
  _id: v.id("feedback"),
  author: feedbackAuthorValidator,
  sentiment: feedbackSentimentValidator,
  comment: v.optional(v.string()),
  createdAt: v.number(),
  messageId: v.optional(v.id("messages")),
  recapId: v.optional(v.id("chatRecaps")),
  repoId: v.optional(v.id("githubRepos")),
  userName: v.optional(v.string()),
  source: feedbackListSourceValidator,
});

function userName(user: Doc<"users"> | null): string | undefined {
  if (!user) return undefined;
  const full =
    user.fullName?.trim() ||
    `${user.firstName ?? ""} ${user.lastName ?? ""}`.trim();
  return full || user.email;
}

/**
 * The newest feedback across every chat the caller can open, newest first,
 * plus reports from outside Eva the caller sent (every one for an Eva admin).
 * Filters (repo, author, sentiment) run on the client over this list.
 */
export const list = authQuery({
  args: {},
  returns: v.array(feedbackListRowValidator),
  handler: async (ctx) => {
    const recent = await ctx.db
      .query("feedback")
      .order("desc")
      .take(FEEDBACK_SCAN_LIMIT);
    const repoCache: RepoCache = new Map();
    const access = new Map<string, boolean>();
    const users = new Map<string, string | undefined>();
    let callerIsAdmin: boolean | undefined;
    const result = [];
    for (const row of recent) {
      let source: Infer<typeof feedbackListSourceValidator>;
      let anchor: { messageId?: Id<"messages">; recapId?: Id<"chatRecaps"> } =
        {};
      if (isChatFeedback(row)) {
        const arg = chatSourceArgFromFields(row);
        if (!arg) continue;
        const key = String(
          row.sourceSessionId ?? row.sourceTaskId ?? row.sourceProjectId,
        );
        let canSee = access.get(key);
        if (canSee === undefined) {
          canSee = await callerCanSeeChatSource(ctx, arg);
          access.set(key, canSee);
        }
        if (!canSee) continue;
        const chatSource = await resolveChatSource(ctx, row, repoCache);
        if (!chatSource) continue;
        source = chatSource;
        anchor = {
          ...(row.messageId ? { messageId: row.messageId } : {}),
          ...(row.recapId ? { recapId: row.recapId } : {}),
        };
      } else {
        if (row.userId !== ctx.userId) {
          callerIsAdmin ??= await isAppAdmin(ctx.db, ctx.userId);
          if (!callerIsAdmin) continue;
        }
        const repo = row.repoId
          ? await repoFromCache(ctx, row.repoId, repoCache)
          : null;
        source = {
          kind: "external",
          ...(repo ? { repoFullName: `${repo.owner}/${repo.name}` } : {}),
          ...(row.client ? { client: row.client } : {}),
        };
      }
      const userKey = String(row.userId);
      if (!users.has(userKey)) {
        users.set(userKey, userName(await ctx.db.get(row.userId)));
      }
      const name = users.get(userKey);
      result.push({
        _id: row._id,
        author: row.author,
        sentiment: row.sentiment,
        ...(row.comment ? { comment: row.comment } : {}),
        createdAt: row.createdAt,
        ...anchor,
        ...(row.repoId ? { repoId: row.repoId } : {}),
        ...(name ? { userName: name } : {}),
        source,
      });
    }
    return result;
  },
});
