import { v, type Infer } from "convex/values";
import { parseAnnotationDisplay } from "@eva/shared/previewAnnotationDisplay";
import { getUserDisplayName } from "@eva/shared/taskDetail";
import { tokenizedToDisplayText } from "@eva/shared/mentionText";
import type { QueryCtx } from "../_generated/server";
import type { Doc, Id } from "../_generated/dataModel";
import { newestChatRows, scanNewestChatRows } from "../_messages/taskEvents";
import { readUsageLimitHold, isHeldByUsageLimit } from "../_queues/usageLimitReset";
import { resolveStorageEntries } from "../_chat/storageUrls";
import { normalizeAIModel } from "../_validators/aiModels";
import { accentColorValidator } from "../_validators/enums";
import { previewPagePointValidator } from "../_validators/tableFields";
import type { previewAnnotationValidator } from "../_validators/tableFields";
import { commentWork } from "../_projects/commentWork";
import { unsentRowsByMessage } from "../_chat/instantSend";
import { canDeletePostedComment } from "./remove";
import { findThreadParticipant } from "../_messages/threadParticipants";

export const MAX_COMMENTS = 200;
const EXCERPT_LENGTH = 280;

export const replyValidator = v.union(
  v.object({ status: v.literal("working") }),
  v.object({ status: v.literal("done"), excerpt: v.string() }),
  v.object({ status: v.literal("stopped") }),
  v.object({ status: v.literal("failed") }),
);

export const attachmentValidator = v.object({
  url: v.string(),
  contentType: v.union(v.string(), v.null()),
});

/** Who wrote a post: the name to show, and the accent that tints their avatar. */
export const authorFields = {
  author: v.string(),
  authorAccent: v.optional(accentColorValidator),
};

const commentFields = {
  ...authorFields,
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
  canDelete: v.boolean(),
  heldUntil: v.optional(v.number()),
};

/** A preview comment posted to the chat: one `messages` row with an `annotation`. */
export const postedCommentValidator = v.object({
  kind: v.literal("message"),
  id: v.id("messages"),
  ...commentFields,
  mine: v.boolean(),
  unsent: v.boolean(),
  reply: v.optional(replyValidator),
  unread: v.boolean(),
  work: v.optional(
    v.union(
      v.literal("queued"),
      v.literal("building"),
      v.literal("in_review"),
      v.literal("merged"),
      v.literal("in_preview"),
    ),
  ),
  resolved: v.optional(v.object({ at: v.number(), byName: v.string() })),
  replies: v.number(),
  replierIds: v.array(v.id("users")),
  lastReplyAt: v.optional(v.number()),
});

export const previewCommentValidator = v.union(
  postedCommentValidator,
  v.object({
    kind: v.literal("queued"),
    id: v.id("queuedMessages"),
    ...commentFields,
  }),
);

/** A chat row that is a preview comment's root, not a reply in its thread. */
export function isPreviewCommentRoot(row: Doc<"messages">): boolean {
  return row.role === "user" && row.annotation !== undefined && row.replyTo === undefined;
}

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

export function replyOf(row: Doc<"messages">) {
  if (row.finishedAt === undefined) return { status: "working" as const };
  if (row.stopped === true) return { status: "stopped" as const };
  if (row.errorDetail !== undefined || row.errorType !== undefined) {
    return { status: "failed" as const };
  }
  return { status: "done" as const, excerpt: plainExcerpt(row.content) };
}

const MAX_EVA_POSTS = 50;

export async function evaPostsOf(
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

async function evaReplyOf(
  ctx: QueryCtx,
  comment: Doc<"messages">,
  evaPosts: readonly Doc<"messages">[],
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

type People = Map<
  Id<"users">,
  { name: string; accent: Infer<typeof accentColorValidator> | undefined }
>;

export async function peopleOf(
  ctx: QueryCtx,
  userIds: readonly Id<"users">[],
): Promise<People> {
  const unique = [...new Set(userIds)];
  const users = await Promise.all(unique.map((id) => ctx.db.get(id)));
  const people: People = new Map();
  unique.forEach((id, index) => {
    const user = users[index];
    if (user) {
      people.set(id, {
        name: getUserDisplayName(user),
        accent: user.customTheme?.accentColor,
      });
    }
  });
  return people;
}

export function nameOf(
  people: People,
  userId: Id<"users"> | undefined,
): string {
  return (userId && people.get(userId)?.name) ?? "Someone";
}

export function authorOf(people: People, userId: Id<"users"> | undefined) {
  return {
    author: nameOf(people, userId),
    authorAccent: userId && people.get(userId)?.accent,
  };
}

export async function attachmentsOf(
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

export function feedbackOf(content: string): string {
  return tokenizedToDisplayText(parseAnnotationDisplay(content)?.feedback ?? content);
}

export async function pinOf(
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

export type UsageLimitWait = {
  resumeAt: number;
  failedReplyIds: Set<Id<"messages">>;
};

/**
 * When the chat waits for a usage-limit reset: the time Eva carries on, and
 * the failed replies whose comments wait for it.
 */
export async function usageLimitWait(
  ctx: QueryCtx,
  chat: Doc<"sessionChats">,
): Promise<UsageLimitWait | null> {
  const hold = await readUsageLimitHold(
    scanNewestChatRows(ctx.db, chat._id, HOLD_SCAN_ROWS),
    Date.now(),
  );
  if (
    hold === null ||
    !isHeldByUsageLimit(hold, normalizeAIModel(chat.lastModel), chat.providerAccountId ?? null)
  ) {
    return null;
  }
  const recent = await newestChatRows(ctx.db, chat._id, HOLD_SCAN_ROWS);
  const failedReplyIds = new Set<Id<"messages">>(
    recent.flatMap((row) => (row.errorType === "rate_limit" ? [row._id] : [])),
  );
  return { resumeAt: hold.resumeAt, failedReplyIds };
}

/**
 * Each preview comment root as the caller sees it: pin, snapshot, Eva's
 * latest reply, resolved state and reply counts. `replies` adds Eva's answers,
 * which are chat messages that `replyCount` misses. Rows that are not comment
 * roots are skipped. The drawer and the Replies list both read this.
 */
export async function postedComments(
  ctx: QueryCtx,
  rows: readonly Doc<"messages">[],
  userId: Id<"users">,
  wait: UsageLimitWait | null,
): Promise<Infer<typeof postedCommentValidator>[]> {
  const roots = rows.filter(isPreviewCommentRoot);
  const people = await peopleOf(ctx, [
    ...roots.flatMap((row) =>
      row.annotation?.resolvedBy ? [row.annotation.resolvedBy] : [],
    ),
    ...roots.flatMap((row) => (row.userId ? [row.userId] : [])),
  ]);
  const chatIds = new Set(
    roots.flatMap((row) => {
      const mayWait = row.quiet !== true && row.answerId === undefined;
      const chatId = mayWait ? ctx.db.normalizeId("sessionChats", row.parentId) : null;
      return chatId ? [chatId] : [];
    }),
  );
  const unsentRows = new Map(
    (await Promise.all([...chatIds].map((id) => unsentRowsByMessage(ctx, id)))).flatMap((byId) => [...byId]),
  );
  const comments = await Promise.all(
    roots.map(async (row) => {
      const annotation = row.annotation;
      if (!annotation) return null;
      const unsentRow = unsentRows.get(row._id);
      const [evaPosts, pin, work, canDelete] = await Promise.all([
        evaPostsOf(ctx, row),
        pinOf(ctx, annotation, row.attachmentStorageIds),
        annotation.resolvedAt === undefined ? commentWork(ctx.db, row._id) : null,
        canDeletePostedComment(ctx, row, userId, unsentRow),
      ]);
      const { reply, unread } = await evaReplyOf(ctx, row, evaPosts, userId);
      const evaAnswers = evaPosts.filter((post) => post.replyTo !== row._id).length;
      const { resolvedAt, resolvedBy } = annotation;
      return {
        kind: "message" as const,
        id: row._id,
        ...authorOf(people, row.userId),
        feedback: feedbackOf(row.content),
        ...pin,
        canDelete,
        mine: row.userId === userId,
        unsent: unsentRow !== undefined,
        ...(wait && (unsentRow || (row.answerId !== undefined && wait.failedReplyIds.has(row.answerId)))
          ? { heldUntil: wait.resumeAt }
          : {}),
        timestamp: row.timestamp,
        replies: (row.replyCount ?? 0) + evaAnswers,
        replierIds: row.replierIds ?? [],
        ...(row.lastReplyAt !== undefined
          ? { lastReplyAt: row.lastReplyAt }
          : {}),
        ...(reply ? { reply } : {}),
        unread,
        ...(work ? { work } : {}),
        ...(resolvedAt !== undefined
          ? { resolved: { at: resolvedAt, byName: nameOf(people, resolvedBy) } }
          : {}),
      };
    }),
  );
  return comments.flatMap((comment) => (comment ? [comment] : []));
}
