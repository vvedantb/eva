import { v, type Infer } from "convex/values";
import {
  buildAnnotationDisplay,
  parseAnnotationDisplay,
} from "@eva/shared/previewAnnotationDisplay";
import { getUserDisplayName } from "@eva/shared/taskDetail";
import { parsePendingQuestion } from "@eva/shared/pendingQuestion";
import { internalMutation, internalQuery, mutation, query } from "./_generated/server";
import { previewCommentsTokenCaller } from "./_auth/previewCommentsToken";
import {
  authMutation,
  authQuery,
  hasRepoAccess,
  normalizeIdOrThrow,
} from "./functions";
import { sendChatMessage } from "./chats";
import { findMainChat, getSessionChatWithAccess } from "./_sessionChats/helpers";
import { findOwnedSession, sessionOwner } from "./_sessions/owner";
import type { MutationCtx, QueryCtx } from "./_generated/server";
import type { Doc, Id } from "./_generated/dataModel";
import {
  LIST_LIMIT,
  READ_PAGE_SIZE,
  pagedReader,
  readAllPages,
} from "./_shared/readLimits";
import { isTaskEvent, newestChatRows } from "./_messages/taskEvents";
import {
  findUsageLimitHold,
  isHeldByUsageLimit,
} from "./_queues/usageLimitReset";
import { resolveStorageEntries } from "./_chat/storageUrls";
import { tokenizedToDisplayText } from "@eva/shared/mentionText";
import { withEvaMentionToken } from "@eva/shared/evaMention";
import { normalizeAIModel } from "./_validators/aiModels";
import {
  previewAnnotationValidator,
  previewPagePointValidator,
} from "./_validators/tableFields";
import { listRepoTeammates, teammateValidator } from "./teamMembers";
import { SHORTCUT_DEFS } from "./_validators/shortcuts";
import { taskHref } from "./_agentTasks/taskHref";
import { tryGetEvaBaseUrl } from "./_env/webAppUrl";
import {
  addThreadReply,
  stickyTurnSettings,
} from "./_sessions/execution";
import {
  findThreadParticipant,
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

const MAX_COMMENTS = 200;
const EXCERPT_LENGTH = 280;

const replyValidator = v.union(
  v.object({ status: v.literal("working") }),
  v.object({ status: v.literal("done"), excerpt: v.string() }),
  v.object({ status: v.literal("stopped") }),
  v.object({ status: v.literal("failed") }),
);

const attachmentValidator = v.object({
  url: v.string(),
  contentType: v.union(v.string(), v.null()),
});

const commentFields = {
  author: v.string(),
  feedback: v.string(),
  element: v.string(),
  pagePath: v.string(),
  pageTitle: v.optional(v.string()),
  timestamp: v.number(),
  selector: v.optional(v.string()),
  path: v.optional(v.string()),
  text: v.optional(v.string()),
  point: v.optional(previewPagePointValidator),
  snapshotUrl: v.optional(v.string()),
  attachments: v.array(attachmentValidator),
  /** Waiting for the chat's usage limit to reset; Eva carries on at this time. */
  heldUntil: v.optional(v.number()),
};

const previewCommentValidator = v.union(
  v.object({
    kind: v.literal("message"),
    id: v.id("messages"),
    ...commentFields,
    reply: v.optional(replyValidator),
    unread: v.boolean(),
    resolved: v.optional(v.object({ at: v.number(), byName: v.string() })),
    replies: v.number(),
    replierIds: v.array(v.id("users")),
    lastReplyAt: v.optional(v.number()),
  }),
  v.object({
    kind: v.literal("queued"),
    id: v.id("queuedMessages"),
    ...commentFields,
  }),
);

function plainExcerpt(markdown: string): string {
  const text = markdown
    .replace(/```[\s\S]*?```/g, " ")
    .replace(/!\[[^\]]*\]\([^)]*\)/g, " ")
    .replace(/\[([^\]]+)\]\([^)]*\)/g, "$1")
    .replace(/[`*_#>]/g, "")
    .replace(/\s+/g, " ")
    .trim();
  return text.length > EXCERPT_LENGTH
    ? `${text.slice(0, EXCERPT_LENGTH - 1)}…`
    : text;
}

function replyOf(row: Doc<"messages">) {
  if (row.finishedAt === undefined) return { status: "working" as const };
  if (row.stopped === true) return { status: "stopped" as const };
  if (row.errorDetail !== undefined || row.errorType !== undefined) {
    return { status: "failed" as const };
  }
  return { status: "done" as const, excerpt: plainExcerpt(row.content) };
}

const MAX_EVA_POSTS = 50;

async function evaPostsOf(
  ctx: QueryCtx,
  comment: Doc<"messages">,
): Promise<Doc<"messages">[]> {
  const [answer, quoting] = await Promise.all([
    comment.answerId === undefined ? null : ctx.db.get(comment.answerId),
    ctx.db
      .query("messages")
      .withIndex("by_reply_quote", (q) => q.eq("replyQuote.messageId", comment._id))
      .take(MAX_EVA_POSTS),
  ]);
  const ownAnswer =
    answer &&
    (answer.replyQuote === undefined || answer.replyQuote.messageId === comment._id)
      ? [answer]
      : [];
  const byId = new Map(
    [...ownAnswer, ...quoting]
      .filter((row) => row.role === "assistant" && row.parentId === comment.parentId)
      .map((row) => [row._id, row]),
  );
  return [...byId.values()].sort((a, b) => a.timestamp - b.timestamp);
}

/** Eva posts the thread shows: a stopped or failed turn is left out. */
function isShownEvaPost(row: Doc<"messages">): boolean {
  return row.stopped !== true && row.errorDetail === undefined && row.errorType === undefined;
}

/**
 * Eva's latest post on the comment, and whether the caller has not read it
 * yet. Only for threads the caller is in: their own comment, or one they
 * replied to or were mentioned in.
 */
async function evaReplyOf(
  ctx: QueryCtx,
  comment: Doc<"messages">,
  evaPosts: Doc<"messages">[],
  userId: Id<"users">,
) {
  const latest = evaPosts.at(-1);
  if (!latest) return { reply: undefined, unread: false };
  const reply = replyOf(latest);
  if (latest.finishedAt === undefined) return { reply, unread: false };
  const own = comment.userId === userId;
  const row = await findThreadParticipant(ctx.db, userId, comment._id);
  return {
    reply,
    unread: (own || row !== null) && latest.finishedAt > (row?.lastReadAt ?? 0),
  };
}

function withAbsoluteEvaLinks(markdown: string): string {
  const base = tryGetEvaBaseUrl();
  return base ? markdown.replace(/\]\(\/(?!\/)/g, `](${base}/`) : markdown;
}

async function namesOf(
  ctx: QueryCtx,
  userIds: readonly Id<"users">[],
): Promise<Map<Id<"users">, string>> {
  const unique = [...new Set(userIds)];
  const users = await Promise.all(unique.map((id) => ctx.db.get(id)));
  const names = new Map<Id<"users">, string>();
  unique.forEach((id, index) => {
    const user = users[index];
    if (user) names.set(id, getUserDisplayName(user));
  });
  return names;
}

function nameOf(
  names: Map<Id<"users">, string>,
  userId: Id<"users"> | undefined,
): string {
  return (userId && names.get(userId)) ?? "Someone";
}

async function attachmentsOf(
  ctx: QueryCtx,
  storageIds: Id<"_storage">[] | undefined,
): Promise<Infer<typeof attachmentValidator>[]> {
  const entries = await resolveStorageEntries(
    (id) => ctx.storage.getUrl(id),
    (id) => ctx.storage.getMetadata(id),
    storageIds,
  );
  return entries.flatMap((entry) =>
    entry.url ? [{ url: entry.url, contentType: entry.contentType }] : [],
  );
}

function feedbackOf(content: string): string {
  return tokenizedToDisplayText(parseAnnotationDisplay(content)?.feedback ?? content);
}

async function pinOf(
  ctx: QueryCtx,
  annotation: Infer<typeof previewAnnotationValidator>,
  attachmentStorageIds: Id<"_storage">[] | undefined,
) {
  const [snapshotUrl, attachments] = await Promise.all([
    annotation.snapshot ? ctx.storage.getUrl(annotation.snapshot) : null,
    attachmentsOf(ctx, attachmentStorageIds),
  ]);
  return {
    element: annotation.element,
    pagePath: annotation.pagePath,
    ...(annotation.pageTitle !== undefined
      ? { pageTitle: annotation.pageTitle }
      : {}),
    ...(annotation.selector !== undefined
      ? { selector: annotation.selector }
      : {}),
    ...(annotation.path !== undefined ? { path: annotation.path } : {}),
    ...(annotation.text !== undefined ? { text: annotation.text } : {}),
    ...(annotation.point !== undefined ? { point: annotation.point } : {}),
    ...(snapshotUrl ? { snapshotUrl } : {}),
    attachments,
  };
}

const HOLD_SCAN_ROWS = 50;

/**
 * When the chat waits for a usage-limit reset: the time Eva carries on, and
 * the failed replies whose comments wait for it.
 */
async function usageLimitWait(ctx: QueryCtx, chat: Doc<"sessionChats">) {
  const recent = await newestChatRows(ctx.db, chat._id, HOLD_SCAN_ROWS);
  const hold = findUsageLimitHold(recent, Date.now());
  if (
    hold === null ||
    !isHeldByUsageLimit(hold, normalizeAIModel(chat.lastModel), chat.providerAccountId ?? null)
  ) {
    return null;
  }
  const failedReplyIds = new Set<Id<"messages">>(
    recent.flatMap((row) => (row.errorType === "rate_limit" ? [row._id] : [])),
  );
  return { resumeAt: hold.resumeAt, failedReplyIds };
}

async function listComments(
  ctx: QueryCtx,
  chatId: Id<"sessionChats">,
  userId: Id<"users">,
) {
  {
    const { chat } = await getSessionChatWithAccess(ctx.db, chatId, userId);
    const parentId = chat._id;
    const [rows, queued, wait] = await Promise.all([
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
      usageLimitWait(ctx, chat),
    ]);
    const heldUntil = wait?.resumeAt;
    const newest = rows
      .filter(
        (row) =>
          row.role === "user" &&
          row.annotation !== undefined &&
          row.replyTo === undefined,
      )
      .sort((a, b) => b._creationTime - a._creationTime)
      .slice(0, MAX_COMMENTS);
    const names = await namesOf(ctx, [
      ...newest.flatMap((row) =>
        row.annotation?.resolvedBy ? [row.annotation.resolvedBy] : [],
      ),
      ...newest.flatMap((row) => (row.userId ? [row.userId] : [])),
      ...queued.flatMap((row) => (row.userId ? [row.userId] : [])),
    ]);
    const messages = await Promise.all(
      newest.map(async (row) => {
        const annotation = row.annotation;
        if (!annotation) return null;
        const [evaPosts, pin] = await Promise.all([
          evaPostsOf(ctx, row),
          pinOf(ctx, annotation, row.attachmentStorageIds),
        ]);
        const { reply, unread } = await evaReplyOf(ctx, row, evaPosts, userId);
        // Eva's answer to the comment is a chat message, not a `replyTo` row,
        // so `replyCount` misses it; the thread shows both.
        const evaAnswers = evaPosts.filter(
          (post) => isShownEvaPost(post) && post.replyTo !== row._id,
        ).length;
        const { resolvedAt, resolvedBy } = annotation;
        return {
          kind: "message" as const,
          id: row._id,
          author: nameOf(names, row.userId),
          feedback: feedbackOf(row.content),
          ...pin,
          ...(row.answerId !== undefined && wait?.failedReplyIds.has(row.answerId) === true
            ? { heldUntil }
            : {}),
          timestamp: row.timestamp,
          replies: (row.replyCount ?? 0) + evaAnswers,
          replierIds: row.replierIds ?? [],
          ...(row.lastReplyAt !== undefined
            ? { lastReplyAt: row.lastReplyAt }
            : {}),
          ...(reply ? { reply } : {}),
          unread,
          ...(resolvedAt !== undefined
            ? {
                resolved: {
                  at: resolvedAt,
                  byName:
                    (resolvedBy && names.get(resolvedBy)) ?? "Someone",
                },
              }
            : {}),
        };
      }),
    );
    const waiting = await Promise.all(
      queued.flatMap((row) => {
        const annotation = row.annotation;
        if (!annotation || row.replyTo !== undefined) return [];
        return [
          pinOf(ctx, annotation, row.attachmentStorageIds).then((pin) => ({
            kind: "queued" as const,
            id: row._id,
            author: nameOf(names, row.userId),
            feedback: feedbackOf(row.displayContent ?? row.content),
            ...pin,
            ...(heldUntil !== undefined ? { heldUntil } : {}),
            timestamp: row.createdAt,
          })),
        ];
      }),
    );
    return [
      ...waiting.sort((a, b) => b.timestamp - a.timestamp),
      ...messages.flatMap((comment) => (comment ? [comment] : [])),
    ];
  }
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
  const chatUrl = `${tryGetEvaBaseUrl() ?? ""}${await taskHref(ctx.db, repo, session)}`;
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

const threadReplyValidator = v.object({
  id: v.id("messages"),
  author: v.string(),
  eva: v.boolean(),
  text: v.string(),
  attachments: v.array(attachmentValidator),
  timestamp: v.number(),
  working: v.boolean(),
});

async function threadOf(
  ctx: QueryCtx,
  rootId: Id<"messages">,
  userId: Id<"users">,
  inChat?: Id<"sessionChats">,
) {
  const { root } = await commentChat(ctx, rootId, userId, inChat);
  const rows = await ctx.db
    .query("messages")
    .withIndex("by_reply_to", (q) => q.eq("replyTo", root._id))
    .take(MAX_COMMENTS);
  const evaPosts = (await evaPostsOf(ctx, root)).filter(isShownEvaPost);
  const posts = [
    ...evaPosts,
    ...rows.filter((row) => row.isSystemAlert !== true && !isTaskEvent(row)),
  ].sort((a, b) => a.timestamp - b.timestamp);
  const names = await namesOf(
    ctx,
    posts.flatMap((row) => (row.userId ? [row.userId] : [])),
  );
  return Promise.all(
    posts.map(async (row) => {
      const eva = row.role === "assistant";
      return {
        id: row._id,
        author: eva ? "Eva" : nameOf(names, row.userId),
        eva,
        text: eva
          ? withAbsoluteEvaLinks(tokenizedToDisplayText(row.content))
          : tokenizedToDisplayText(row.content),
        attachments: await attachmentsOf(ctx, row.attachmentStorageIds),
        timestamp: row.timestamp,
        working: eva && row.finishedAt === undefined,
      };
    }),
  );
}

const threadQuestionValidator = v.union(
  v.object({
    askedAt: v.number(),
    questions: v.array(
      v.object({
        question: v.string(),
        header: v.string(),
        multiSelect: v.boolean(),
        options: v.array(v.object({ label: v.string(), description: v.string() })),
      }),
    ),
  }),
  v.null(),
);

async function commentChat(
  ctx: QueryCtx,
  rootId: Id<"messages">,
  userId: Id<"users">,
  inChat?: Id<"sessionChats">,
) {
  const root = await ctx.db.get(rootId);
  const chatId = root ? ctx.db.normalizeId("sessionChats", root.parentId) : null;
  if (!root || !chatId || (inChat !== undefined && inChat !== chatId)) {
    throw new Error("Comment not found");
  }
  const { chat } = await getSessionChatWithAccess(ctx.db, chatId, userId);
  return { root, chat };
}

async function questionOf(
  ctx: QueryCtx,
  rootId: Id<"messages">,
  userId: Id<"users">,
  inChat?: Id<"sessionChats">,
) {
  const { root, chat } = await commentChat(ctx, rootId, userId, inChat);
  const pin = chat.pinnedQuestion;
  if (pin?.messageId === undefined) return null;
  const [asker, posts] = await Promise.all([
    ctx.db.get(pin.messageId),
    evaPostsOf(ctx, root),
  ]);
  const asked =
    asker !== null &&
    posts.some((post) => post._id === asker._id || post.timestamp === asker.timestamp);
  const questions = asked ? parsePendingQuestion(pin.payload) : null;
  return questions ? { askedAt: pin.askedAt, questions } : null;
}

async function answerQuestionIn(
  ctx: MutationCtx,
  params: {
    userId: Id<"users">;
    id: Id<"messages">;
    askedAt: number;
    answer: string;
    inChat?: Id<"sessionChats">;
  },
): Promise<null> {
  const { chat } = await commentChat(ctx, params.id, params.userId, params.inChat);
  if (chat.pinnedQuestion?.askedAt !== params.askedAt) {
    throw new Error("This question was already answered");
  }
  await sendChatMessage(
    { ...ctx, userId: params.userId },
    { target: chat._id, message: params.answer, timeZone: undefined },
  );
  await ctx.db.patch(chat._id, { pinnedQuestion: undefined });
  return null;
}

/** The chat's pinned question, when Eva asked it about this comment. */
export const question = authQuery({
  args: { id: v.id("messages") },
  returns: threadQuestionValidator,
  handler: (ctx, args) => questionOf(ctx, args.id, ctx.userId),
});

export const answerQuestion = authMutation({
  args: { id: v.id("messages"), askedAt: v.number(), answer: v.string() },
  returns: v.null(),
  handler: (ctx, args) =>
    answerQuestionIn(ctx, { userId: ctx.userId, ...args }),
});

/** A preview comment's thread replies, oldest first, for the comments drawer. */
export const thread = authQuery({
  args: { id: v.id("messages") },
  returns: v.array(threadReplyValidator),
  handler: (ctx, args) => threadOf(ctx, args.id, ctx.userId),
});

async function replyInThread(
  ctx: MutationCtx,
  params: {
    userId: Id<"users">;
    id: string;
    content: string;
    attachmentStorageIds: Id<"_storage">[];
    inChat?: Id<"sessionChats">;
  },
): Promise<null> {
  const rootId = normalizeIdOrThrow(ctx.db, "messages", params.id, "Comment");
  const root = await ctx.db.get(rootId);
  const chatId = root ? ctx.db.normalizeId("sessionChats", root.parentId) : null;
  if (!chatId) throw new Error("Comment not found");
  const { chat } = await getSessionChatWithAccess(ctx.db, chatId, params.userId);
  await addThreadReply(ctx, {
    userId: params.userId,
    rootId,
    content: withEvaMentionToken(params.content),
    settings: stickyTurnSettings(
      chat,
      normalizeAIModel(chat.lastModel),
      params.attachmentStorageIds,
    ),
    inChat: params.inChat,
  });
  return null;
}

/**
 * Replies in a preview comment's thread: the same path as a chat thread reply
 * (`addThreadReply`). A typed "@Eva" becomes the token, so it wakes Eva on the
 * chat's sticky model. `attachments`: the reply's files, from
 * `messages.generateUploadUrl`.
 */
export const reply = authMutation({
  args: {
    id: v.id("messages"),
    content: v.string(),
    attachments: v.optional(v.array(v.id("_storage"))),
  },
  returns: v.null(),
  handler: (ctx, args) =>
    replyInThread(ctx, {
      userId: ctx.userId,
      id: args.id,
      content: args.content,
      attachmentStorageIds: args.attachments ?? [],
    }),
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

/** `previewComments.thread` for a direct link, limited to the token's chat. */
export const threadByToken = query({
  args: { token: v.string(), id: v.id("messages") },
  returns: v.union(v.array(threadReplyValidator), v.null()),
  handler: async (ctx, args) => {
    const caller = await previewCommentsTokenCaller(ctx.db, args.token);
    if (!caller) return null;
    await requireCommentInChat(ctx, caller.chatId, args.id);
    return await threadOf(ctx, args.id, caller.userId, caller.chatId);
  },
});

/** `previewComments.question` for a direct link, limited to the token's chat. */
export const questionByToken = query({
  args: { token: v.string(), id: v.id("messages") },
  returns: threadQuestionValidator,
  handler: async (ctx, args) => {
    const caller = await previewCommentsTokenCaller(ctx.db, args.token);
    if (!caller) return null;
    await requireCommentInChat(ctx, caller.chatId, args.id);
    return await questionOf(ctx, args.id, caller.userId, caller.chatId);
  },
});

/** `previewComments.answerQuestion` for a direct link, limited to the token's chat. */
export const answerQuestionByToken = mutation({
  args: {
    token: v.string(),
    id: v.id("messages"),
    askedAt: v.number(),
    answer: v.string(),
  },
  returns: v.null(),
  handler: async (ctx, args) => {
    const caller = await requireTokenCaller(ctx, args.token);
    await requireCommentInChat(ctx, caller.chatId, args.id);
    return await answerQuestionIn(ctx, {
      userId: caller.userId,
      id: args.id,
      askedAt: args.askedAt,
      answer: args.answer,
      inChat: caller.chatId,
    });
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

/** `previewComments.reply` for a direct link, limited to the token's chat. */
export const replyByToken = mutation({
  args: {
    token: v.string(),
    id: v.id("messages"),
    content: v.string(),
    attachments: v.optional(v.array(v.id("_storage"))),
  },
  returns: v.null(),
  handler: async (ctx, args) => {
    const caller = await requireTokenCaller(ctx, args.token);
    await requireCommentInChat(ctx, caller.chatId, args.id);
    return await replyInThread(ctx, {
      userId: caller.userId,
      id: args.id,
      content: args.content,
      attachmentStorageIds: args.attachments ?? [],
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
    if (!caller) return null;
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
    await requireCommentInChat(ctx, caller.chatId, args.rootId);
    const root = await ctx.db.get(args.rootId);
    if (root) await markThreadRead(ctx, caller.userId, root, false);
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
    return await homeRepoMentionItems(ctx.db, session.repoId);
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
