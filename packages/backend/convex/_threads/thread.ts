import { readStreamContent } from "../streaming";
import { v, type Infer } from "convex/values";
import { tokenizedToDisplayText } from "@eva/shared/mentionText";
import { withEvaMentionToken } from "@eva/shared/evaMention";
import { parsePendingQuestion } from "@eva/shared/pendingQuestion";
import { threadAnswerContent } from "@eva/shared";
import type { MutationCtx, QueryCtx } from "../_generated/server";
import type { Doc, Id } from "../_generated/dataModel";
import { getSessionChatWithAccess, type SessionChatContext } from "../_sessionChats/helpers";
import { taskReadOnlyReason } from "../functions";
import { isTaskEvent } from "../_messages/taskEvents";
import { messageMediaStorageIds } from "../_messages/media";
import { MAX_THREAD_REPLIES } from "../_messages/replies";
import { SMALL_SET_LIMIT } from "../_shared/readLimits";
import { findOpenTurn } from "../_chat/turnStore";
import { tryGetEvaBaseUrl } from "../_env/webAppUrl";
import { messageFields } from "../_validators/tableFields";
import { normalizeAIModel } from "../_validators/aiModels";
import { sendChatMessage } from "../chats";
import { addThreadReply, stickyTurnSettings } from "../_sessions/execution";
import {
  attachmentValidator,
  attachmentsOf,
  evaPostsOf,
  isPreviewCommentRoot,
  authorFields,
  authorOf,
  peopleOf,
  replyOf,
  replyValidator,
  postedCommentValidator,
  postedComments,
  usageLimitWait,
} from "../_previewComments/comments";

const postValidator = v.object({
  id: v.id("messages"),
  ...authorFields,
  eva: v.boolean(),
  mine: v.boolean(),
  text: v.string(),
  attachments: v.array(attachmentValidator),
  timestamp: v.number(),
  working: v.boolean(),
  reactions: messageFields.reactions,
});

/**
 * Every reply thread, a chat message's or a preview comment's: its root and
 * replies as posts. The signed-in `threads` functions and the preview link's
 * token twins in `previewComments` both read and answer threads through this
 * module, so there is one post shape, one question and one reply path.
 */
export const threadValidator = v.union(
  v.null(),
  v.object({
    root: v.union(
      v.object({ kind: v.literal("chat"), post: postValidator }),
      v.object({ kind: v.literal("preview"), comment: postedCommentValidator }),
    ),
    posts: v.array(postValidator),
    canReply: v.boolean(),
  }),
);

const questionsValidator = v.array(
  v.object({
    question: v.string(),
    header: v.string(),
    multiSelect: v.boolean(),
    options: v.array(v.object({ label: v.string(), description: v.string() })),
  }),
);

/**
 * The open question Eva asked in this thread, and how it is answered:
 * `pinned` (a coordinator chat's question), `blocking` (a running turn waits
 * for it) or `reply` (the answer goes in as a thread reply).
 */
export const threadQuestionValidator = v.union(
  v.null(),
  v.object({ kind: v.literal("pinned"), askedAt: v.number(), questions: questionsValidator }),
  v.object({ kind: v.literal("blocking"), toolUseId: v.string(), questions: questionsValidator }),
  v.object({ kind: v.literal("reply"), questions: questionsValidator }),
);

export const questionAnswerTargetValidator = v.union(
  v.object({ kind: v.literal("pinned"), askedAt: v.number() }),
  v.object({ kind: v.literal("blocking"), toolUseId: v.string() }),
  v.object({ kind: v.literal("reply") }),
);

type ThreadChat = SessionChatContext & { root: Doc<"messages"> };

/** The thread's root and chat, when the caller may read it; `inChat` limits a token caller to its chat. */
export async function threadChat(
  ctx: QueryCtx,
  rawRootId: string,
  userId: Id<"users">,
  inChat?: Id<"sessionChats">,
): Promise<ThreadChat | null> {
  const rootId = ctx.db.normalizeId("messages", rawRootId);
  const root = rootId ? await ctx.db.get(rootId) : null;
  if (!root || root.replyTo !== undefined) return null;
  const chatId = ctx.db.normalizeId("sessionChats", root.parentId);
  if (!chatId || (inChat !== undefined && inChat !== chatId)) return null;
  return { root, ...(await getSessionChatWithAccess(ctx.db, chatId, userId)) };
}

function withAbsoluteEvaLinks(markdown: string): string {
  const base = tryGetEvaBaseUrl();
  return base ? markdown.replace(/\]\(\/(?!\/)/g, `](${base}/`) : markdown;
}

const FAILED_REPLY_TEXT = "Eva stopped before finishing this reply.";

function isFailedEvaPost(row: Doc<"messages">): boolean {
  return (
    row.role === "assistant" &&
    (row.stopped === true || row.errorDetail !== undefined || row.errorType !== undefined)
  );
}

async function replyRows(ctx: QueryCtx, root: Doc<"messages">): Promise<Doc<"messages">[]> {
  const [replies, answers] = await Promise.all([
    ctx.db
      .query("messages")
      .withIndex("by_reply_to", (q) => q.eq("replyTo", root._id))
      .take(MAX_THREAD_REPLIES),
    evaPostsOf(ctx, root),
  ]);
  const byId = new Map(
    [...answers, ...replies]
      .filter((row) => !isTaskEvent(row))
      .map((row) => [row._id, row]),
  );
  return [...byId.values()].sort((a, b) => a.timestamp - b.timestamp);
}

async function liveContent(ctx: QueryCtx, chatId: Id<"sessionChats">): Promise<string | undefined> {
  const row = await ctx.db
    .query("streamingActivity")
    .withIndex("by_entity", (q) => q.eq("entityId", String(chatId)))
    .first();
  return row ? (await readStreamContent(ctx.db, row)) || undefined : undefined;
}

export async function threadOf(
  ctx: QueryCtx,
  { root, chat, session }: ThreadChat,
  userId: Id<"users">,
): Promise<Infer<typeof threadValidator>> {
  const rows = await replyRows(ctx, root);
  const working = rows.some((row) => row.role === "assistant" && row.finishedAt === undefined);
  const [people, live] = await Promise.all([
    peopleOf(ctx, [root, ...rows].flatMap((row) => (row.userId ? [row.userId] : []))),
    working ? liveContent(ctx, chat._id) : undefined,
  ]);
  const postOf = async (row: Doc<"messages">) => {
    const eva = row.role === "assistant";
    const rowWorking = eva && row.finishedAt === undefined;
    const raw = rowWorking ? (live ?? row.content) : row.content;
    const content = raw.trim() === "" && isFailedEvaPost(row) ? FAILED_REPLY_TEXT : raw;
    return {
      id: row._id,
      ...(eva ? { author: "Eva" } : authorOf(people, row.userId)),
      eva,
      mine: !eva && row.userId === userId,
      text: eva
        ? withAbsoluteEvaLinks(tokenizedToDisplayText(content))
        : tokenizedToDisplayText(content),
      attachments: await attachmentsOf(ctx, [
        ...(row.attachmentStorageIds ?? []),
        ...messageMediaStorageIds(row),
      ]),
      timestamp: row.timestamp,
      working: rowWorking,
      ...(row.reactions ? { reactions: row.reactions } : {}),
    };
  };
  const [rootView, posts, readOnlyReason] = await Promise.all([
    isPreviewCommentRoot(root)
      ? usageLimitWait(ctx, chat)
          .then((wait) => postedComments(ctx, [root], userId, wait))
          .then(([comment]) => (comment ? { kind: "preview" as const, comment } : null))
      : postOf(root).then((post) => ({ kind: "chat" as const, post })),
    Promise.all(rows.map(postOf)),
    taskReadOnlyReason(ctx.db, session),
  ]);
  return rootView ? { root: rootView, posts, canReply: readOnlyReason === undefined } : null;
}

export const latestAnswerValidator = v.union(
  v.null(),
  v.object({ status: v.literal("question") }),
  replyValidator,
);

/** Eva's newest reply in a thread, for the line under its root in the chat. */
export async function latestAnswerIn(
  ctx: QueryCtx,
  rootId: Id<"messages">,
): Promise<Infer<typeof latestAnswerValidator>> {
  let repliedSince = false;
  for await (const row of ctx.db
    .query("messages")
    .withIndex("by_reply_to", (q) => q.eq("replyTo", rootId))
    .order("desc")) {
    if (row.isSystemAlert === true || isTaskEvent(row)) continue;
    if (row.role !== "assistant") {
      repliedSince = true;
      continue;
    }
    return !repliedSince && row.pendingQuestion !== undefined
      ? { status: "question" }
      : replyOf(row);
  }
  return null;
}

export async function threadQuestionOf(
  ctx: QueryCtx,
  { root, chat, session }: ThreadChat,
): Promise<Infer<typeof threadQuestionValidator>> {
  if ((await taskReadOnlyReason(ctx.db, session)) !== undefined) return null;
  const rows = await replyRows(ctx, root);
  const pin = chat.pinnedQuestion;
  if (pin) {
    const asker = pin.messageId === undefined ? null : await ctx.db.get(pin.messageId);
    const asked =
      asker !== null &&
      rows.some((row) => row._id === asker._id || row.timestamp === asker.timestamp);
    const questions = asked ? parsePendingQuestion(pin.payload) : null;
    if (questions) return { kind: "pinned", askedAt: pin.askedAt, questions };
  }
  const entityId = String(chat._id);
  const turn = await findOpenTurn(ctx, chat._id);
  if (turn?.replyTo === root._id) {
    const [blocking, streaming] = await Promise.all([
      ctx.db
        .query("pendingQuestions")
        .withIndex("by_entity", (q) => q.eq("entityId", entityId))
        .take(SMALL_SET_LIMIT)
        .then((list) =>
          list.filter((row) => row.answer === undefined).sort((a, b) => a.createdAt - b.createdAt)[0],
        ),
      ctx.db
        .query("streamingActivity")
        .withIndex("by_entity", (q) => q.eq("entityId", entityId))
        .first(),
    ]);
    const blockingQuestions = blocking ? parsePendingQuestion(blocking.payload) : null;
    if (blocking && blockingQuestions) {
      return { kind: "blocking", toolUseId: blocking.toolUseId, questions: blockingQuestions };
    }
    const streamed = streaming?.pendingQuestion ? parsePendingQuestion(streaming.pendingQuestion) : null;
    if (streamed) return { kind: "reply", questions: streamed };
  }
  const last = rows.at(-1);
  const saved = last?.role === "assistant" && last.pendingQuestion ? parsePendingQuestion(last.pendingQuestion) : null;
  return saved ? { kind: "reply", questions: saved } : null;
}

export async function replyIn(
  ctx: MutationCtx,
  params: {
    userId: Id<"users">;
    rootId: string;
    content: string;
    attachmentStorageIds: Id<"_storage">[];
    inChat?: Id<"sessionChats">;
    steer?: boolean;
  },
): Promise<Id<"messages">> {
  const thread = await threadChat(ctx, params.rootId, params.userId, params.inChat);
  if (!thread) throw new Error("Message not found");
  return await addThreadReply(ctx, {
    userId: params.userId,
    rootId: thread.root._id,
    content: withEvaMentionToken(params.content),
    settings: stickyTurnSettings(
      thread.chat,
      normalizeAIModel(thread.chat.lastModel),
      params.attachmentStorageIds,
    ),
    inChat: params.inChat,
    steer: params.steer,
  });
}

export async function answerQuestionIn(
  ctx: MutationCtx,
  params: {
    userId: Id<"users">;
    rootId: string;
    target: Infer<typeof questionAnswerTargetValidator>;
    answer: string;
    inChat?: Id<"sessionChats">;
  },
): Promise<null> {
  const thread = await threadChat(ctx, params.rootId, params.userId, params.inChat);
  if (!thread) throw new Error("Message not found");
  const { chat } = thread;
  switch (params.target.kind) {
    case "pinned": {
      if (chat.pinnedQuestion?.askedAt !== params.target.askedAt) {
        throw new Error("This question was already answered");
      }
      await sendChatMessage(
        { ...ctx, userId: params.userId },
        { target: chat._id, message: params.answer, timeZone: undefined },
      );
      await ctx.db.patch(chat._id, { pinnedQuestion: undefined });
      return null;
    }
    case "blocking": {
      const { toolUseId } = params.target;
      const row = await ctx.db
        .query("pendingQuestions")
        .withIndex("by_entity_tool", (q) => q.eq("entityId", String(chat._id)).eq("toolUseId", toolUseId))
        .first();
      if (!row || row.answer !== undefined) throw new Error("This question was already answered");
      await ctx.db.patch(row._id, { answer: params.answer, answeredAt: Date.now() });
      return null;
    }
    case "reply":
      await replyIn(ctx, {
        userId: params.userId,
        rootId: params.rootId,
        content: threadAnswerContent(params.answer),
        attachmentStorageIds: [],
        inChat: params.inChat,
      });
      return null;
  }
}
