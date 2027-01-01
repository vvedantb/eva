import { v, type Infer } from "convex/values";
import { internalMutation } from "./_generated/server";
import type { QueryCtx } from "./_generated/server";
import type { Doc, Id } from "./_generated/dataModel";
import {
  assertMessageParentAccess,
  assertMessageReadAccess,
  scopedListQuery,
  type ScopedListCtx,
  authMutation,
} from "./functions";
import { messageFields, recordingChapterValidator, variationValidator } from "./validators";
import {
  appendMediaStorageIds,
  incomingMediaStorageIds,
  messageMediaStorageIds,
  messageNeedsUrlResolution,
} from "./_messages/media";
import { fullActivity, storeActivity, transcriptActivity } from "./_messages/activityLog";
import { resolveExperimentalFlags } from "./_auth/experimentalFlags";
import { resolveStorageEntries } from "./_chat/storageUrls";
import {
  collectForkPrefix,
  threadCardText,
  threadRootContent,
  threadRootPreview,
} from "@eva/shared";
import { MAX_THREAD_REPLIES } from "./_messages/replies";
import {
  evaReactionResultValidator,
  messageEvaAnswers,
  saveReaction,
} from "./_messages/reactions";
import { answerByReaction } from "./_messages/reactionAnswer";
import { canReactTo, EVA_REACTOR } from "@eva/shared/messageReactions";
import { resolveChatParent } from "./_chat/chatParent";
import {
  chatEntityKindValidator,
  messageReactionKeyValidator,
} from "./_validators/enums";
import {
  isPreviewCommentRoot,
  authorFields,
  authorOf,
  peopleOf,
  postedCommentValidator,
  postedComments,
  usageLimitWait,
} from "./_previewComments/comments";
import {
  isTaskEvent,
  newestChatRow,
  newestChatRows,
  readTaskEventRows,
  taskEventRowValidator,
} from "./_messages/taskEvents";
import { findOpenTurn } from "./_chat/turnStore";
import { forwardTaskMediaToCoordinator } from "./_projects/taskMedia";
import {
  READ_PAGE_SIZE,
  SMALL_SET_LIMIT,
  pagedReader,
  readAllPages,
} from "./_shared/readLimits";

const parentIdValidator = messageFields.parentId;

const messageValidator = v.object({
  _id: v.id("messages"),
  _creationTime: v.number(),
  ...messageFields,
  media: v.optional(
    v.array(
      v.object({
        url: v.union(v.string(), v.null()),
        contentType: v.union(v.string(), v.null()),
        name: v.union(v.string(), v.null()),
        chapters: v.optional(v.array(recordingChapterValidator)),
      }),
    ),
  ),
  attachmentUrls: v.optional(v.array(v.union(v.string(), v.null()))),
  attachments: v.optional(
    v.array(
      v.object({
        url: v.union(v.string(), v.null()),
        contentType: v.union(v.string(), v.null()),
      }),
    ),
  ),
  annotationSnapshotUrl: v.optional(v.string()),
  stepsFolded: v.optional(v.literal(true)),
});

/** Temporary upload URL for a composer image attachment (client POSTs the file, then sends the message). */
export const generateUploadUrl = authMutation({
  args: {},
  returns: v.string(),
  handler: async (ctx) => ctx.storage.generateUploadUrl(),
});

const MAX_TAIL = 400;

type MessageRange =
  | { kind: "all" }
  | { kind: "tail"; count: number }
  | { kind: "opened"; count: number; openedAt: number }
  | { kind: "since"; creationTime: number }
  | { kind: "before"; creationTime: number; count: number }
  | { kind: "allBefore"; creationTime: number };

function messageRange(args: {
  tail?: number;
  openedAt?: number;
  since?: number;
  before?: number;
}): MessageRange {
  const { tail, openedAt, since, before } = args;
  if (
    tail !== undefined &&
    (!Number.isInteger(tail) || tail < 1 || tail > MAX_TAIL)
  ) {
    throw new Error(`tail must be an integer from 1 to ${MAX_TAIL}`);
  }
  if (openedAt !== undefined) {
    if (tail === undefined || since !== undefined || before !== undefined) {
      throw new Error("openedAt needs tail, and no since or before");
    }
    return { kind: "opened", count: tail, openedAt };
  }
  if (since !== undefined) {
    if (tail !== undefined || before !== undefined) {
      throw new Error("since cannot be combined with tail or before");
    }
    return { kind: "since", creationTime: since };
  }
  if (before !== undefined) {
    return tail === undefined
      ? { kind: "allBefore", creationTime: before }
      : { kind: "before", creationTime: before, count: tail };
  }
  return tail === undefined ? { kind: "all" } : { kind: "tail", count: tail };
}

async function readMessages(
  db: QueryCtx["db"],
  parentId: typeof parentIdValidator.type,
  range: MessageRange,
): Promise<Doc<"messages">[]> {
  const pages = (
    lowerBound: number | undefined,
    upperBound: number | undefined,
  ) =>
    readAllPages((cursor) =>
      pagedReader(db)
        .query("messages")
        .withIndex("by_parent_reply_event", (q) => {
          const top = q.eq("parentId", parentId).eq("replyTo", undefined).eq("taskEvent.field", undefined);
          if (lowerBound !== undefined) {
            return top.gte("_creationTime", lowerBound);
          }
          return upperBound === undefined
            ? top
            : top.lt("_creationTime", upperBound);
        })
        .paginate({ cursor, numItems: READ_PAGE_SIZE }),
    );
  switch (range.kind) {
    case "all":
      return pages(undefined, undefined);
    case "since":
      return pages(range.creationTime, undefined);
    case "opened": {
      const [earlier, later] = await Promise.all([
        newestChatRows(db, parentId, range.count, {
          kind: "topLevel",
          before: range.openedAt,
        }),
        pages(range.openedAt, undefined),
      ]);
      return [...earlier.reverse(), ...later];
    }
    case "tail":
      return (
        await newestChatRows(db, parentId, range.count, { kind: "topLevel" })
      ).reverse();
    case "before":
      return (
        await newestChatRows(db, parentId, range.count, {
          kind: "topLevel",
          before: range.creationTime,
        })
      ).reverse();
    case "allBefore":
      return pages(undefined, range.creationTime);
  }
}

async function withMessageUrls(
  ctx: Pick<QueryCtx, "storage">,
  m: Doc<"messages">,
) {
  if (!messageNeedsUrlResolution(m)) {
    return m;
  }
  const getUrl = (id: Id<"_storage">) => ctx.storage.getUrl(id);
  const getMetadata = (id: Id<"_storage">) => ctx.storage.getMetadata(id);
  const mediaIds = messageMediaStorageIds(m);
  const snapshot = m.annotation?.snapshot;
  const [attachmentEntries, mediaEntries, snapshotUrl] = await Promise.all([
    m.attachmentStorageIds
      ? resolveStorageEntries(getUrl, getMetadata, m.attachmentStorageIds)
      : undefined,
    mediaIds.length > 0
      ? resolveStorageEntries(getUrl, getMetadata, mediaIds)
      : undefined,
    snapshot ? getUrl(snapshot) : null,
  ]);
  return {
    ...m,
    media: mediaEntries?.map((entry) => ({
      url: entry.url,
      contentType: entry.contentType,
      name: m.mediaNames?.[entry.id] ?? null,
      chapters: m.mediaChapters?.[entry.id],
    })),
    attachmentUrls: attachmentEntries
      ? attachmentEntries.map((entry) => entry.url)
      : undefined,
    attachments: attachmentEntries?.map((entry) => ({
      url: entry.url,
      contentType: entry.contentType,
    })),
    ...(snapshotUrl ? { annotationSnapshotUrl: snapshotUrl } : {}),
  };
}

async function resolveMessageUrls(
  ctx: Pick<QueryCtx, "db" | "storage">,
  parentId: typeof parentIdValidator.type,
  range: MessageRange,
) {
  const messages = await readMessages(ctx.db, parentId, range);
  if (!messages.some(messageNeedsUrlResolution)) {
    return messages;
  }
  return Promise.all(messages.map((m) => withMessageUrls(ctx, m)));
}

async function showsTranscriptSteps(ctx: ScopedListCtx) {
  const clerkId = ctx.scope?.clerkId;
  if (!clerkId) return resolveExperimentalFlags(await ctx.db.get(ctx.userId)).claudeStyleActivity;
  const optedIn = await ctx.db.query("users")
    .withIndex("by_clerk_and_expanded_steps", q =>
      q.eq("clerkId", clerkId).eq("experimentalFlags.claudeStyleActivity", true),
    )
    .first();
  return optedIn?._id === ctx.userId;
}

/**
 * Lists all messages for a parent entity (session, doc, etc.) with resolved
 * media URLs.
 *
 * A finished turn ships without its steps (`stepsFolded`), and any other log
 * without its expanded-only detail: the heaviest things on this subscription,
 * and invisible until a reader opens them. `activityLogById` serves the full
 * payload for the one turn that gets opened.
 *
 * The whole list of a 400-message chat reads 5.6 MB and returns 3.2 MB (load
 * test, 2026-11-09), so the web app never asks for it (mobile still does).
 * Every result is oldest first:
 * - `tail` + `openedAt`: the newest `tail` messages created before `openedAt`
 *   and every later one. A chat opens from this and stays on it, so its rows
 *   load once and new messages never push one out.
 * - `tail` alone, then `since` (every message created at or after it): how
 *   phone apps built before 25 December 2026 open a chat. Delete both once
 *   those are gone.
 * - `before` + `tail`: the newest `tail` messages created before `before`. One
 *   page of older history; its args are fixed, so it caches like any query.
 *   `before` alone: every message created before it (find and fork, until
 *   they run on the server).
 * Task event lines (`taskEvent`) are not here: `listTaskEvents` serves them.
 * See `useChatTranscript` in the web app.
 */
export const listByParent = scopedListQuery({
  args: {
    parentId: parentIdValidator,
    tail: v.optional(v.number()),
    openedAt: v.optional(v.number()),
    since: v.optional(v.number()),
    before: v.optional(v.number()),
  },
  returns: v.array(messageValidator),
  handler: async (ctx, args) => {
    await assertMessageReadAccess(ctx, args.parentId);
    const messages = await resolveMessageUrls(ctx, args.parentId, messageRange(args));
    const showsSteps = messages.some(message => message.foldedActivity || (message.finishedAt && message.activityLog))
      && await showsTranscriptSteps(ctx);
    return Promise.all(messages.map(async ({ foldedActivity, ...message }) => ({
      ...message,
      ...await transcriptActivity(ctx.db, { ...message, foldedActivity }, showsSteps),
    })));
  },
});

/**
 * The task event lines of a chat (`taskEvent`: "Vedant changed status To do
 * → In progress"), oldest first, with names resolved. `listByParent` leaves
 * them out, so they never take a transcript page's place; the client places
 * each one by its `timestamp` among the rows it has loaded
 * (`@eva/shared/taskEvents`). A migrated event keeps its original time while
 * its row is new, so this is the only order that puts it where it happened.
 */
export const listTaskEvents = scopedListQuery({
  args: { parentId: parentIdValidator },
  returns: v.array(taskEventRowValidator),
  handler: async (ctx, args) => {
    await assertMessageReadAccess(ctx, args.parentId);
    return await readTaskEventRows(ctx.db, args.parentId);
  },
});


/**
 * A chat's thread roots in transcript order, for the thread panel's previous
 * and next: only roots carry `lastReplyAt`, so the index skips every other row.
 */
export const listThreadRoots = scopedListQuery({
  args: { parentId: parentIdValidator },
  returns: v.array(v.id("messages")),
  handler: async (ctx, args) => {
    await assertMessageReadAccess(ctx, args.parentId);
    const roots = await ctx.db
      .query("messages")
      .withIndex("by_parent_and_last_reply_at", (q) =>
        q.eq("parentId", args.parentId).gt("lastReplyAt", 0),
      )
      .take(MAX_THREAD_REPLIES);
    return roots
      .sort((a, b) => a._creationTime - b._creationTime)
      .map((root) => root._id);
  },
});

/**
 * Puts one of the caller's reactions on a message, or takes it off. A new ✅
 * or ❌ on Eva's open yes/no question also answers it (`answerByReaction`).
 */
export const setReaction = authMutation({
  args: {
    messageId: v.string(),
    key: messageReactionKeyValidator,
    on: v.boolean(),
  },
  returns: v.null(),
  handler: async (ctx, args) => {
    const messageId = ctx.db.normalizeId("messages", args.messageId);
    const message = messageId ? await ctx.db.get(messageId) : null;
    if (!message) throw new Error("Message not found");
    await assertMessageParentAccess(ctx.db, message.parentId, ctx.userId);
    const alreadyOn = (message.reactions ?? []).some(
      (row) => row.key === args.key && row.by === ctx.userId,
    );
    await saveReaction(ctx, message, { key: args.key, by: ctx.userId }, args.on);
    if (args.on && !alreadyOn) await answerByReaction(ctx, message, args.key);
    return null;
  },
});

/**
 * Eva's own reaction, from the `react_to_message` MCP tool, which has already
 * checked the sandbox token. Only people's messages in her own chat; without
 * `messageId`, the message she answers now.
 */
export const setEvaReaction = internalMutation({
  args: {
    entityKind: chatEntityKindValidator,
    entityId: v.string(),
    messageId: v.optional(v.string()),
    key: messageReactionKeyValidator,
    on: v.boolean(),
  },
  returns: evaReactionResultValidator,
  handler: async (
    ctx,
    args,
  ): Promise<Infer<typeof evaReactionResultValidator>> => {
    const refused = (reason: string) => ({ status: "refused" as const, reason });
    const parentId = await resolveChatParent(
      ctx.db,
      args.entityKind,
      args.entityId,
    );
    if (!parentId) {
      return refused("This sandbox is not attached to a chat any more.");
    }
    if (args.messageId === undefined) {
      const asked = await messageEvaAnswers(ctx, parentId);
      if (!asked) {
        return refused(
          "No person's message started this turn. Pass messageId to react to another one.",
        );
      }
      await saveReaction(ctx, asked, { key: args.key, by: EVA_REACTOR }, args.on);
      return { status: "saved", messageId: asked._id };
    }
    const messageId = ctx.db.normalizeId("messages", args.messageId);
    const message = messageId ? await ctx.db.get(messageId) : null;
    if (
      message?.parentId !== parentId ||
      message.role !== "user" ||
      isTaskEvent(message) ||
      !canReactTo(message)
    ) {
      return refused("messageId must name a person's message in this chat.");
    }
    await saveReaction(ctx, message, { key: args.key, by: EVA_REACTOR }, args.on);
    return { status: "saved", messageId: message._id };
  },
});

const chatThreadSummaryValidator = v.object({
  kind: v.literal("chat"),
  rootId: v.id("messages"),
  preview: v.string(),
  content: v.string(),
  authorId: v.optional(v.id("users")),
  ...authorFields,
  rootAt: v.number(),
  replyCount: v.number(),
  lastReplyAt: v.number(),
  replierIds: v.array(v.id("users")),
});

const threadSummaryValidator = v.union(
  chatThreadSummaryValidator,
  v.object({
    kind: v.literal("preview"),
    rootId: v.id("messages"),
    lastReplyAt: v.number(),
    comment: postedCommentValidator,
  }),
);

async function commentsOfRoots(
  ctx: QueryCtx,
  parentId: Doc<"messages">["parentId"],
  roots: Doc<"messages">[],
  userId: Id<"users">,
) {
  if (roots.length === 0) return [];
  const chatId = ctx.db.normalizeId("sessionChats", parentId);
  const chat = chatId ? await ctx.db.get(chatId) : null;
  const wait = chat ? await usageLimitWait(ctx, chat) : null;
  return postedComments(ctx, roots, userId, wait);
}

/**
 * The chat's messages that have replies, latest reply first. A preview
 * comment comes with its full comment, so it shows as in the drawer.
 */
export const listThreadSummaries = scopedListQuery({
  args: { parentId: parentIdValidator },
  returns: v.array(threadSummaryValidator),
  handler: async (ctx, args) => {
    await assertMessageReadAccess(ctx, args.parentId);
    const roots = await ctx.db
      .query("messages")
      .withIndex("by_parent_and_last_reply_at", (q) =>
        q.eq("parentId", args.parentId).gt("lastReplyAt", 0),
      )
      .order("desc")
      .take(MAX_THREAD_REPLIES);
    const [people, comments] = await Promise.all([
      peopleOf(
        ctx,
        roots.flatMap((root) =>
          root.role === "user" && root.userId ? [root.userId] : [],
        ),
      ),
      commentsOfRoots(
        ctx,
        args.parentId,
        roots.filter(isPreviewCommentRoot),
        ctx.userId,
      ),
    ]);
    const commentById = new Map(comments.map((comment) => [comment.id, comment]));
    return roots.map((root): Infer<typeof threadSummaryValidator> => {
      const lastReplyAt = root.lastReplyAt ?? 0;
      const comment = commentById.get(root._id);
      if (comment) {
        return { kind: "preview", rootId: root._id, lastReplyAt, comment };
      }
      const authorId = root.role === "user" ? root.userId : undefined;
      return {
        kind: "chat",
        rootId: root._id,
        preview: threadCardText(root.content),
        content: threadRootContent(root.content),
        authorId,
        ...(root.role === "user" ? authorOf(people, authorId) : { author: "Eva" }),
        rootAt: root.timestamp,
        replyCount: root.replyCount ?? 0,
        lastReplyAt,
        replierIds: root.replierIds ?? [],
      };
    });
  },
});

/**
 * The thread Eva's open turn answers in, or null when no turn is open or it
 * answers in the chat itself. The chat then shows "Eva is replying in a
 * thread" (or "has a question") with the root's first words instead of a
 * running bubble, and her question card moves to the thread.
 */
export const openThreadTurn = scopedListQuery({
  args: { parentId: parentIdValidator },
  returns: v.union(
    v.null(),
    v.object({
      rootId: v.id("messages"),
      preview: v.string(),
      hasQuestion: v.boolean(),
    }),
  ),
  handler: async (ctx, args) => {
    await assertMessageReadAccess(ctx, args.parentId);
    const replyTo = (await findOpenTurn(ctx, args.parentId))?.replyTo;
    const root = replyTo === undefined ? null : await ctx.db.get(replyTo);
    if (!root) return null;
    const entityId = String(args.parentId);
    const [questions, streaming] = await Promise.all([
      ctx.db
        .query("pendingQuestions")
        .withIndex("by_entity", (q) => q.eq("entityId", entityId))
        .take(SMALL_SET_LIMIT),
      ctx.db
        .query("streamingActivity")
        .withIndex("by_entity", (q) => q.eq("entityId", entityId))
        .first(),
    ]);
    return {
      rootId: root._id,
      preview: threadRootPreview(root.content),
      hasQuestion:
        questions.some((row) => row.answer === undefined) ||
        Boolean(streaming?.pendingQuestion),
    };
  },
});

/**
 * Whether a chat has any message created before `before`: tells the web app
 * if history sits above its live rows. Reads one row plus any task event
 * lines above it, which `listByParent` leaves out too.
 */
export const hasMessagesBefore = scopedListQuery({
  args: { parentId: parentIdValidator, before: v.number() },
  returns: v.boolean(),
  handler: async (ctx, args) => {
    await assertMessageReadAccess(ctx, args.parentId);
    const older = await newestChatRow(ctx.db, args.parentId, {
      kind: "topLevel",
      before: args.before,
    });
    return older !== null;
  },
});

const SEARCH_MIN_QUERY_LENGTH = 3;
const SEARCH_HIT_LIMIT = 50;

/**
 * Find-in-chat for history the web app has not loaded: the oldest message
 * created before `before` whose text matches `query`, or null. The client
 * loads down to it, then finds and highlights in the loaded rows as before.
 *
 * Convex search matches whole words, and the last word by its start ("auth"
 * finds "authentication"; "thenticat" finds nothing). Hits come by
 * relevance, so the oldest of the top `SEARCH_HIT_LIMIT` is returned.
 */
export const searchOlderByParent = scopedListQuery({
  args: { parentId: parentIdValidator, query: v.string(), before: v.number() },
  returns: v.union(v.id("messages"), v.null()),
  handler: async (ctx, args) => {
    await assertMessageReadAccess(ctx, args.parentId);
    const query = args.query.trim();
    if (query.length < SEARCH_MIN_QUERY_LENGTH) return null;
    const hits = await ctx.db
      .query("messages")
      .withSearchIndex("search_content", (q) =>
        q.search("content", query).eq("parentId", args.parentId),
      )
      .take(SEARCH_HIT_LIMIT);
    let oldest: Doc<"messages"> | undefined;
    for (const hit of hits) {
      if (
        hit.isSystemAlert === true ||
        hit.replyTo !== undefined ||
        isTaskEvent(hit) ||
        hit._creationTime >= args.before
      ) {
        continue;
      }
      if (!oldest || hit._creationTime < oldest._creationTime) oldest = hit;
    }
    return oldest?._id ?? null;
  },
});

/**
 * The transcript a fork carries: every turn up to and including
 * `throughMessageId`, built here so the client need not load the chat's
 * history. Null when the id is unknown (an optimistic row), belongs to another
 * chat, or cannot be forked (`collectForkPrefix`).
 */
export const forkPrefixByParent = scopedListQuery({
  args: { parentId: parentIdValidator, throughMessageId: v.string() },
  returns: v.union(
    v.object({
      throughMessageId: v.string(),
      turns: v.array(
        v.object({
          messageId: v.string(),
          role: v.union(v.literal("user"), v.literal("assistant")),
          text: v.string(),
        }),
      ),
    }),
    v.null(),
  ),
  handler: async (ctx, args) => {
    await assertMessageReadAccess(ctx, args.parentId);
    const throughId = ctx.db.normalizeId("messages", args.throughMessageId);
    if (!throughId) return null;
    const through = await ctx.db.get(throughId);
    if (!through || through.parentId !== args.parentId) return null;
    const rows = await readAllPages((cursor) =>
      pagedReader(ctx.db)
        .query("messages")
        .withIndex("by_parent", (q) =>
          q
            .eq("parentId", args.parentId)
            .lte("_creationTime", through._creationTime),
        )
        .paginate({ cursor, numItems: READ_PAGE_SIZE }),
    );
    const prefix = collectForkPrefix(
      rows.filter((row) => !isTaskEvent(row)).map((row) => ({
        id: row._id,
        role: row.role,
        content: row.content,
        isSystemAlert: row.isSystemAlert,
      })),
      args.throughMessageId,
    );
    return (
      prefix && {
        throughMessageId: prefix.throughMessageId,
        turns: [...prefix.turns],
      }
    );
  },
});

/**
 * User messages before the live transcript, oldest first. The jump rail and
 * composer reuse this range as older pages load and new turns arrive.
 */
export const listUserMessagesByParent = scopedListQuery({
  args: { parentId: parentIdValidator, before: v.number() },
  returns: v.array(
    v.object({
      _id: v.id("messages"),
      _creationTime: v.number(),
      content: v.string(),
      isSystemAlert: v.optional(v.boolean()),
    }),
  ),
  handler: async (ctx, args) => {
    await assertMessageReadAccess(ctx, args.parentId);
    const rows = await readAllPages((cursor) =>
      pagedReader(ctx.db)
        .query("messages")
        .withIndex("by_parent_and_role", (q) =>
            q.eq("parentId", args.parentId).eq("role", "user").lt("_creationTime", args.before),
        )
        .paginate({ cursor, numItems: READ_PAGE_SIZE }),
    );
    return rows
      .filter((row) => row.replyTo === undefined && !isTaskEvent(row))
      .map((row) => ({
      _id: row._id,
      _creationTime: row._creationTime,
      content: row.content,
      ...(row.isSystemAlert === undefined
        ? {}
        : { isSystemAlert: row.isSystemAlert }),
    }));
  },
});

/**
 * The untrimmed activity payload for one message, fetched when a reader expands
 * a turn whose steps `listByParent` folded or trimmed.
 *
 * Takes a plain string because the chat renders optimistic rows under
 * client-minted ids; `normalizeId` rejects those the same way it rejects a
 * deleted row, so the caller gets `null` rather than an argument error.
 */
export const activityLogById = scopedListQuery({
  args: { messageId: v.string() },
  returns: v.union(v.string(), v.null()),
  handler: async (ctx, args) => {
    const messageId = ctx.db.normalizeId("messages", args.messageId);
    if (!messageId) return null;
    const message = await ctx.db.get(messageId);
    if (!message) return null;
    await assertMessageReadAccess(ctx, message.parentId);
    return (await fullActivity(ctx.db, message)) ?? null;
  },
});

async function turnReplyMessage(
  db: QueryCtx["db"],
  turnId: string | undefined,
): Promise<Doc<"messages"> | null> {
  if (turnId === undefined) return null;
  const id = db.normalizeId("turns", turnId);
  if (!id) return null;
  const turn = await db.get(id);
  if (turn?.placeholderMessageId === undefined) return null;
  return await db.get(turn.placeholderMessageId);
}

/**
 * Updates an exact message, else the turn's own reply, else the latest
 * message. A call with no media is the sandbox's report that its capture
 * harvest found nothing; it still settles a project task's turn-end wake.
 */
export const updateLastInternal = internalMutation({
  args: {
    parentId: parentIdValidator,
    messageId: v.optional(v.id("messages")),
    turnId: v.optional(v.string()),
    content: v.optional(v.string()),
    activityLog: v.optional(v.string()),
    variations: v.optional(v.array(variationValidator)),
    imageStorageId: v.optional(v.id("_storage")),
    videoStorageId: v.optional(v.id("_storage")),
    mediaStorageIds: v.optional(v.array(v.id("_storage"))),
    mediaNames: messageFields.mediaNames,
    mediaChapters: messageFields.mediaChapters,
    requesterUserId: v.optional(v.id("users")),
  },
  returns: v.null(),
  handler: async (ctx, args) => {
    if (args.requesterUserId !== undefined) {
      await assertMessageParentAccess(
        ctx.db,
        args.parentId,
        args.requesterUserId,
      );
    }
    const target = args.messageId
      ? await ctx.db.get(args.messageId)
      : ((await turnReplyMessage(ctx.db, args.turnId)) ??
        (await newestChatRow(ctx.db, args.parentId)));
    if (!target || target.parentId !== args.parentId) return null;

    const patch: {
      content?: string;
      activityLog?: string;
      foldedActivity?: Doc<"messages">["foldedActivity"];
      variations?: (typeof variationValidator.type)[];
      mediaStorageIds?: Id<"_storage">[];
      mediaNames?: Record<Id<"_storage">, string>;
      mediaChapters?: Doc<"messages">["mediaChapters"];
    } = {};
    if (args.content !== undefined) patch.content = args.content;
    if (args.activityLog !== undefined) {
      Object.assign(patch, await storeActivity(ctx.db, target, args.activityLog));
    }
    if (args.variations !== undefined) patch.variations = args.variations;

    const mediaStorageIds = appendMediaStorageIds(target.mediaStorageIds, args);
    if (mediaStorageIds !== undefined) {
      patch.mediaStorageIds = mediaStorageIds;
    }
    if (args.mediaNames !== undefined) {
      patch.mediaNames = { ...target.mediaNames, ...args.mediaNames };
    }
    if (args.mediaChapters !== undefined) {
      patch.mediaChapters = { ...target.mediaChapters, ...args.mediaChapters };
    }

    if (Object.keys(patch).length > 0) await ctx.db.patch(target._id, patch);
    await forwardTaskMediaToCoordinator(ctx, {
      reply: target,
      mediaStorageIds: incomingMediaStorageIds(args),
      mediaNames: args.mediaNames,
      mediaChapters: args.mediaChapters,
    });
    return null;
  },
});
