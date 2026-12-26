import { v } from "convex/values";
import { buildAnnotationDisplay } from "@eva/shared/previewAnnotationDisplay";
import { internalMutation, internalQuery, mutation, query } from "./_generated/server";
import { previewCommentsTokenCaller } from "./_auth/previewCommentsToken";
import {
  authMutation,
  authQuery,
  hasRepoAccess,
  isOnSomeoneElsesComputer,
  normalizeIdOrThrow,
} from "./functions";
import { sendChatMessage } from "./chats";
import { findMainChat, getSessionChatWithAccess } from "./_sessionChats/helpers";
import { findOwnedSession, sessionOwner } from "./_sessions/owner";
import type { MutationCtx, QueryCtx } from "./_generated/server";
import type { Id } from "./_generated/dataModel";
import {
  LIST_LIMIT,
  READ_PAGE_SIZE,
  pagedReader,
  readAllPages,
} from "./_shared/readLimits";
import { previewAnnotationValidator } from "./_validators/tableFields";
import { listRepoTeammates, teammateValidator } from "./teamMembers";
import { SHORTCUT_DEFS } from "./_validators/shortcuts";
import { entityHref } from "@eva/shared";
import { ownedSessionHref } from "./_sessions/addToProject";
import { tryGetEvaBaseUrl } from "./_env/webAppUrl";
import {
  markThreadRead,
  threadReadState,
  threadReadStateValidator,
} from "./_messages/threadParticipants";
import {
  dataMentionItemValidator,
  entityValidator,
  homeRepoMentionItems,
  readableEntity,
} from "./_mentions/listData";
import {
  MAX_COMMENTS,
  feedbackOf,
  isPreviewCommentRoot,
  authorOf,
  peopleOf,
  pinOf,
  postedComments,
  previewCommentValidator,
  usageLimitWait,
} from "./_previewComments/comments";
import {
  canDeleteQueuedComment,
  commentIdValidator,
  removalValidator,
  removeComment,
} from "./_previewComments/remove";
import {
  answerQuestionIn,
  questionAnswerTargetValidator,
  replyIn,
  threadChat,
  threadOf,
  threadQuestionOf,
  threadQuestionValidator,
  threadValidator,
} from "./_threads/thread";

async function listComments(
  ctx: QueryCtx,
  chatId: Id<"sessionChats">,
  userId: Id<"users">,
) {
  const { chat } = await getSessionChatWithAccess(ctx.db, chatId, userId);
  const parentId = chat._id;
  const [rows, queued] = await Promise.all([
    readAllPages((cursor) =>
      pagedReader(ctx.db)
        .query("messages")
        .withIndex("by_parent_and_annotation_page", (q) =>
          q.eq("parentId", parentId).gte("annotation.pagePath", ""),
        )
        .paginate({ cursor, numItems: READ_PAGE_SIZE }),
    ),
    ctx.db
      .query("queuedMessages")
      .withIndex("by_parent_and_created", (q) => q.eq("parentId", parentId))
      .take(LIST_LIMIT),
  ]);
  const newest = rows
    .filter(isPreviewCommentRoot)
    .sort((a, b) => b._creationTime - a._creationTime)
    .slice(0, MAX_COMMENTS);
  const waitingRows = queued.flatMap((row) =>
    row.annotation && row.replyTo === undefined && row.shownAsSent !== true
      ? [{ row, annotation: row.annotation }]
      : [],
  );
  if (newest.length === 0 && waitingRows.length === 0) return [];
  const wait = await usageLimitWait(ctx, chat);
  const heldUntil = wait?.resumeAt;
  const [messages, people] = await Promise.all([
    postedComments(ctx, newest, userId, wait),
    peopleOf(ctx, waitingRows.flatMap(({ row }) => (row.userId ? [row.userId] : []))),
  ]);
  const waiting = await Promise.all(
    waitingRows.map(async ({ row, annotation }) => ({
      kind: "queued" as const,
      id: row._id,
      ...authorOf(people, row.userId),
      feedback: feedbackOf(row.displayContent ?? row.content),
      ...(await pinOf(ctx, annotation, row.attachmentStorageIds)),
      canDelete: canDeleteQueuedComment(row, userId),
      ...(heldUntil !== undefined ? { heldUntil } : {}),
      timestamp: row.createdAt,
    })),
  );
  return [...waiting.sort((a, b) => b.timestamp - a.timestamp), ...messages];
}

const linksValidator = v.union(
  v.object({ chatUrl: v.string(), chatTitle: v.string(), previewUrl: v.string() }),
  v.null(),
);

async function linksOf(
  ctx: QueryCtx,
  chatId: Id<"sessionChats">,
  userId: Id<"users">,
) {
  const { session } = await getSessionChatWithAccess(ctx.db, chatId, userId);
  const repo = await ctx.db.get(session.repoId);
  if (!repo) return null;
  const page =
    (await ownedSessionHref(ctx.db, session)) ??
    entityHref("session", repo, session.numId);
  const chatUrl = `${tryGetEvaBaseUrl() ?? ""}${page}`;
  return { chatUrl, chatTitle: session.title, previewUrl: `${chatUrl}/preview` };
}

/** The chat that gets the comments: its title and Eva page, and its Preview tab, so a comment link opens Eva from inside the preview too. */
export const links = authQuery({
  args: { chatId: v.id("sessionChats") },
  returns: linksValidator,
  handler: (ctx, args) => linksOf(ctx, args.chatId, ctx.userId),
});

export const list = authQuery({
  args: { chatId: v.id("sessionChats") },
  returns: v.array(previewCommentValidator),
  handler: (ctx, args) => listComments(ctx, args.chatId, ctx.userId),
});

async function setCommentResolved(
  ctx: MutationCtx,
  userId: Id<"users">,
  id: Id<"messages">,
  resolved: boolean,
): Promise<null> {
  const row = await ctx.db.get(id);
  const chatId = row ? ctx.db.normalizeId("sessionChats", row.parentId) : null;
  if (!row || !row.annotation || !chatId) {
    throw new Error("Comment not found");
  }
  await getSessionChatWithAccess(ctx.db, chatId, userId);
  const { resolvedAt, resolvedBy, ...open } = row.annotation;
  void resolvedAt;
  void resolvedBy;
  await ctx.db.patch(row._id, {
    annotation: resolved
      ? { ...open, resolvedAt: Date.now(), resolvedBy: userId }
      : open,
  });
  return null;
}

export const setResolved = authMutation({
  args: { id: v.id("messages"), resolved: v.boolean() },
  returns: v.null(),
  handler: (ctx, args) =>
    setCommentResolved(ctx, ctx.userId, args.id, args.resolved),
});

/** Takes back the caller's own comment while Eva does not have it (`removeComment`). */
export const remove = authMutation({
  args: { id: commentIdValidator },
  returns: removalValidator,
  handler: (ctx, args) => removeComment(ctx, { userId: ctx.userId, id: args.id }),
});

/**
 * The user and chat a preview comments token is minted for: the grant's user
 * and the main chat of the session that owns `sandboxId`. A project preview's
 * hidden session has no chat of its own in Eva: its comments go to the
 * project's Eva chat, as in the embedded Preview tab. Null when the sandbox
 * has no session or the user may not open it.
 */
export const linkTarget = internalQuery({
  args: {
    clerkUserId: v.string(),
    repoId: v.id("githubRepos"),
    sandboxId: v.string(),
  },
  returns: v.union(
    v.object({
      userId: v.id("users"),
      chatId: v.id("sessionChats"),
    }),
    v.null(),
  ),
  handler: async (ctx, args) => {
    const user = await ctx.db
      .query("users")
      .withIndex("by_clerk_id", (q) => q.eq("clerkId", args.clerkUserId))
      .first();
    if (!user || !(await hasRepoAccess(ctx.db, args.repoId, user._id))) {
      return null;
    }
    const session = await ctx.db
      .query("sessions")
      .withIndex("by_sandbox", (q) => q.eq("sandboxId", args.sandboxId))
      .first();
    if (!session || session.repoId !== args.repoId) return null;
    if (isOnSomeoneElsesComputer(session, user._id)) return null;
    const owner = sessionOwner(session);
    const chatSession =
      owner.kind === "projectPreview"
        ? await findOwnedSession(ctx.db, {
            kind: "project",
            projectId: owner.projectId,
          })
        : session;
    if (!chatSession) return null;
    const chat = await findMainChat(ctx.db, chatSession._id);
    if (!chat) return null;
    return {
      userId: user._id,
      chatId: chat._id,
    };
  },
});

export const listForUser = internalQuery({
  args: { userId: v.string(), chatId: v.string() },
  returns: v.array(previewCommentValidator),
  handler: (ctx, args) =>
    listComments(
      ctx,
      normalizeIdOrThrow(ctx.db, "sessionChats", args.chatId, "Chat"),
      normalizeIdOrThrow(ctx.db, "users", args.userId, "User"),
    ),
});

/** The user's Select element shortcut, so a direct link matches the Preview tab. */
export const selectShortcutForUser = internalQuery({
  args: { userId: v.string() },
  returns: v.string(),
  handler: async (ctx, args) => {
    const user = await ctx.db.get(normalizeIdOrThrow(ctx.db, "users", args.userId, "User"));
    return (
      user?.shortcutOverrides?.previewSelectElement ??
      SHORTCUT_DEFS.previewSelectElement.defaultHotkey
    );
  },
});

/** Throws unless the token's user may still open the token's chat. */
export const requireAccessForUser = internalQuery({
  args: { userId: v.string(), chatId: v.string() },
  returns: v.null(),
  handler: async (ctx, args) => {
    await getSessionChatWithAccess(
      ctx.db,
      normalizeIdOrThrow(ctx.db, "sessionChats", args.chatId, "Chat"),
      normalizeIdOrThrow(ctx.db, "users", args.userId, "User"),
    );
    return null;
  },
});

export const setResolvedForUser = internalMutation({
  args: {
    userId: v.string(),
    chatId: v.string(),
    id: v.string(),
    resolved: v.boolean(),
  },
  returns: v.null(),
  handler: async (ctx, args) => {
    const id = normalizeIdOrThrow(ctx.db, "messages", args.id, "Comment");
    await requireCommentInChat(
      ctx,
      normalizeIdOrThrow(ctx.db, "sessionChats", args.chatId, "Chat"),
      id,
    );
    return await setCommentResolved(
      ctx,
      normalizeIdOrThrow(ctx.db, "users", args.userId, "User"),
      id,
      args.resolved,
    );
  },
});

function storageIdsOf(ctx: MutationCtx, raw: string[]): Id<"_storage">[] {
  return raw.map((value) => {
    const id = ctx.db.system.normalizeId("_storage", value);
    if (!id) throw new Error("Attachment not found");
    return id;
  });
}

/** Sends a comment from a direct link: the same path as the Eva page's card. */
export const sendForUser = internalMutation({
  args: {
    userId: v.string(),
    chatId: v.string(),
    feedback: v.string(),
    prompt: v.string(),
    ref: previewAnnotationValidator,
    attachments: v.array(v.string()),
  },
  returns: v.null(),
  handler: async (ctx, args) => {
    const feedback = args.feedback.trim();
    if (!feedback) throw new Error("Write a note first");
    const userId = normalizeIdOrThrow(ctx.db, "users", args.userId, "User");
    const attachmentStorageIds = storageIdsOf(ctx, args.attachments);
    return sendChatMessage(
      { ...ctx, userId },
      {
        target: args.chatId,
        message: args.prompt,
        displayContent: buildAnnotationDisplay(feedback, args.ref),
        annotation: args.ref,
        attachmentStorageIds:
          attachmentStorageIds.length > 0 ? attachmentStorageIds : undefined,
        timeZone: undefined,
      },
    );
  },
});

async function requireTokenCaller(
  ctx: QueryCtx | MutationCtx,
  token: string,
): Promise<{ userId: Id<"users">; chatId: Id<"sessionChats"> }> {
  const caller = await previewCommentsTokenCaller(ctx.db, token);
  if (!caller) throw new Error("This preview link has expired. Reload it.");
  return caller;
}

async function requireCommentInChat(
  ctx: QueryCtx,
  chatId: Id<"sessionChats">,
  id: Id<"messages">,
): Promise<void> {
  const comment = await ctx.db.get(id);
  if (
    !comment ||
    comment.parentId !== chatId ||
    comment.annotation === undefined ||
    comment.replyTo !== undefined
  ) {
    throw new Error("Comment not found");
  }
}

/** `previewComments.list` for a direct link: the token's chat. Null for an expired token. */
export const listByToken = query({
  args: { token: v.string() },
  returns: v.union(v.array(previewCommentValidator), v.null()),
  handler: async (ctx, args) => {
    const caller = await previewCommentsTokenCaller(ctx.db, args.token);
    return caller ? await listComments(ctx, caller.chatId, caller.userId) : null;
  },
});

/** `previewComments.links` for a direct link. */
export const linksByToken = query({
  args: { token: v.string() },
  returns: linksValidator,
  handler: async (ctx, args) => {
    const caller = await previewCommentsTokenCaller(ctx.db, args.token);
    return caller ? await linksOf(ctx, caller.chatId, caller.userId) : null;
  },
});




/**
 * `teamMembers.listForRepo` for a direct link: the teammates on the token
 * chat's repo, by name only. The previewed page's own scripts can read the
 * token, so emails stay out.
 */
export const peopleByToken = query({
  args: { token: v.string() },
  returns: v.union(v.array(teammateValidator), v.null()),
  handler: async (ctx, args) => {
    const caller = await previewCommentsTokenCaller(ctx.db, args.token);
    if (!caller) return null;
    const { session } = await getSessionChatWithAccess(ctx.db, caller.chatId, caller.userId);
    const teammates = await listRepoTeammates(ctx.db, session.repoId, caller.userId);
    return teammates.flatMap(({ _id, fullName }) => (fullName ? [{ _id, fullName }] : []));
  },
});

/** `previewComments.setResolved` for a direct link, limited to the token's chat. */
export const setResolvedByToken = mutation({
  args: { token: v.string(), id: v.id("messages"), resolved: v.boolean() },
  returns: v.null(),
  handler: async (ctx, args) => {
    const caller = await requireTokenCaller(ctx, args.token);
    await requireCommentInChat(ctx, caller.chatId, args.id);
    return await setCommentResolved(ctx, caller.userId, args.id, args.resolved);
  },
});

/** `previewComments.remove` for a direct link, limited to the token's chat. */
export const removeByToken = mutation({
  args: { token: v.string(), id: commentIdValidator },
  returns: removalValidator,
  handler: async (ctx, args) => {
    const caller = await requireTokenCaller(ctx, args.token);
    return await removeComment(ctx, {
      userId: caller.userId,
      id: args.id,
      inChat: caller.chatId,
    });
  },
});

/** `threads.readState` for a direct link, limited to the token chat's comments. */
export const threadReadStateByToken = query({
  args: { token: v.string(), rootId: v.id("messages") },
  returns: threadReadStateValidator,
  handler: async (ctx, args) => {
    const caller = await previewCommentsTokenCaller(ctx.db, args.token);
    if (!caller || !(await ctx.db.get(args.rootId))) return null;
    await requireCommentInChat(ctx, caller.chatId, args.rootId);
    return await threadReadState(ctx.db, caller.userId, args.rootId);
  },
});

/** `threads.markRead` for a direct link, limited to the token chat's comments. */
export const markThreadReadByToken = mutation({
  args: { token: v.string(), rootId: v.id("messages") },
  returns: v.null(),
  handler: async (ctx, args) => {
    const caller = await requireTokenCaller(ctx, args.token);
    const root = await ctx.db.get(args.rootId);
    if (!root) return null;
    await requireCommentInChat(ctx, caller.chatId, args.rootId);
    await markThreadRead(ctx, caller.userId, root, false);
    return null;
  },
});

/**
 * `mentions.listData` for a direct link: the `#` candidates of the token
 * chat's repo. Other repos stay out, since the previewed page can read the token.
 */
export const mentionDataByToken = query({
  args: { token: v.string() },
  returns: v.array(dataMentionItemValidator),
  handler: async (ctx, args) => {
    const caller = await previewCommentsTokenCaller(ctx.db, args.token);
    if (!caller) return [];
    const { session } = await getSessionChatWithAccess(ctx.db, caller.chatId, caller.userId);
    return await homeRepoMentionItems(ctx.db, session.repoId, caller.userId);
  },
});

/** `mentions.getEntity` for a direct link, limited to the token chat's repo. */
export const mentionEntityByToken = query({
  args: { token: v.string(), id: v.string() },
  returns: v.union(entityValidator, v.null()),
  handler: async (ctx, args) => {
    const caller = await previewCommentsTokenCaller(ctx.db, args.token);
    if (!caller) return null;
    const { session } = await getSessionChatWithAccess(ctx.db, caller.chatId, caller.userId);
    return await readableEntity(ctx.db, args.id, caller.userId, session.repoId);
  },
});

/** `messages.generateUploadUrl` for a direct link's reply attachments. */
export const generateUploadUrlByToken = mutation({
  args: { token: v.string() },
  returns: v.string(),
  handler: async (ctx, args) => {
    const caller = await requireTokenCaller(ctx, args.token);
    await getSessionChatWithAccess(ctx.db, caller.chatId, caller.userId);
    return await ctx.storage.generateUploadUrl();
  },
});

/** `threads.posts` for a direct link, limited to the token chat's comments. */
export const threadPostsByToken = query({
  args: { token: v.string(), rootId: v.string() },
  returns: threadValidator,
  handler: async (ctx, args) => {
    const caller = await previewCommentsTokenCaller(ctx.db, args.token);
    const thread = caller ? await tokenThread(ctx, caller, args.rootId) : null;
    return thread && caller ? await threadOf(ctx, thread, caller.userId) : null;
  },
});

/** `threads.question` for a direct link, limited to the token chat's comments. */
export const threadQuestionByToken = query({
  args: { token: v.string(), rootId: v.string() },
  returns: threadQuestionValidator,
  handler: async (ctx, args) => {
    const caller = await previewCommentsTokenCaller(ctx.db, args.token);
    const thread = caller ? await tokenThread(ctx, caller, args.rootId) : null;
    return thread ? await threadQuestionOf(ctx, thread) : null;
  },
});

/** `threads.reply` for a direct link, limited to the token chat's comments. */
export const threadReplyByToken = mutation({
  args: {
    token: v.string(),
    rootId: v.string(),
    content: v.string(),
    attachments: v.optional(v.array(v.id("_storage"))),
    steer: v.optional(v.boolean()),
  },
  returns: v.id("messages"),
  handler: async (ctx, args) => {
    const caller = await requireTokenCaller(ctx, args.token);
    await requireTokenThread(ctx, caller, args.rootId);
    return await replyIn(ctx, {
      userId: caller.userId,
      rootId: args.rootId,
      content: args.content,
      attachmentStorageIds: args.attachments ?? [],
      steer: args.steer,
      inChat: caller.chatId,
    });
  },
});

/** `threads.answerQuestion` for a direct link, limited to the token chat's comments. */
export const answerThreadQuestionByToken = mutation({
  args: {
    token: v.string(),
    rootId: v.string(),
    target: questionAnswerTargetValidator,
    answer: v.string(),
  },
  returns: v.null(),
  handler: async (ctx, args) => {
    const caller = await requireTokenCaller(ctx, args.token);
    await requireTokenThread(ctx, caller, args.rootId);
    return await answerQuestionIn(ctx, {
      userId: caller.userId,
      rootId: args.rootId,
      target: args.target,
      answer: args.answer,
      inChat: caller.chatId,
    });
  },
});

async function tokenThread(
  ctx: QueryCtx,
  caller: { userId: Id<"users">; chatId: Id<"sessionChats"> },
  rawRootId: string,
) {
  const rootId = ctx.db.normalizeId("messages", rawRootId);
  if (!rootId || !(await ctx.db.get(rootId))) return null;
  await requireCommentInChat(ctx, caller.chatId, rootId);
  return await threadChat(ctx, rootId, caller.userId, caller.chatId);
}

async function requireTokenThread(
  ctx: QueryCtx,
  caller: { userId: Id<"users">; chatId: Id<"sessionChats"> },
  rawRootId: string,
): Promise<void> {
  if (!(await tokenThread(ctx, caller, rawRootId))) throw new Error("Comment not found");
}
