import type { WithoutSystemFields } from "convex/server";
import type { DatabaseReader, MutationCtx } from "../_generated/server";
import type { Doc, Id } from "../_generated/dataModel";
import {
  threadPrompt,
  type ThreadPost,
  type ThreadWork,
  type ThreadWorkPr,
} from "@eva/shared/threadPrompt";
import { findLatestTurn, findOpenTurn } from "../_chat/turnStore";
import { isTaskEvent } from "./taskEvents";

/** Avatars under a thread root: its most recent distinct repliers. */
export const MAX_THREAD_REPLIERS = 3;

/** Replies a thread panel loads at once; older ones past this are not shown. */
export const MAX_THREAD_REPLIES = 500;

/** Most project tasks one thread root links to (`threadTaskIds`). */
const MAX_THREAD_TASKS = 20;

/** Longest task summary the thread prompt keeps. */
const MAX_TASK_SUMMARY_CHARS = 200;

type ThreadRow = Pick<
  Doc<"messages">,
  | "role"
  | "content"
  | "timestamp"
  | "userId"
  | "sentViaOrchestrator"
  | "systemSender"
  | "attachmentStorageIds"
  | "mediaStorageIds"
  | "imageStorageId"
  | "videoStorageId"
  | "mediaNames"
>;

/** A thread row that is conversation: not a task event, alert or empty placeholder. */
function isThreadPost(row: Doc<"messages">): boolean {
  return (
    !isTaskEvent(row) && row.isSystemAlert !== true && row.content.trim() !== ""
  );
}

function rowAttachments(row: ThreadRow): string[] {
  const ids = [
    ...(row.attachmentStorageIds ?? []),
    ...(row.mediaStorageIds ?? []),
    ...(row.imageStorageId ? [row.imageStorageId] : []),
    ...(row.videoStorageId ? [row.videoStorageId] : []),
  ];
  return ids.map((id) => row.mediaNames?.[id] ?? "file");
}

async function threadPost(
  db: DatabaseReader,
  row: ThreadRow,
  names: Map<Id<"users">, string>,
): Promise<ThreadPost> {
  const base = {
    at: row.timestamp,
    text: row.content,
    attachments: rowAttachments(row),
  };
  if (row.role === "assistant") return { ...base, author: { kind: "eva" } };
  if (
    row.userId === undefined ||
    row.sentViaOrchestrator === true ||
    row.systemSender !== undefined
  ) {
    return { ...base, author: { kind: "automated" } };
  }
  let name = names.get(row.userId);
  if (name === undefined) {
    const user = await db.get(row.userId);
    name = user?.fullName?.trim() || user?.firstName?.trim() || "Someone";
    names.set(row.userId, name);
  }
  return { ...base, author: { kind: "person", name } };
}

function firstLine(text: string): string {
  const line = text
    .split("\n")
    .map((part) => part.trim())
    .find((part) => part !== "");
  if (line === undefined) return "";
  return line.length <= MAX_TASK_SUMMARY_CHARS
    ? line
    : `${line.slice(0, MAX_TASK_SUMMARY_CHARS)}…`;
}

function prOf(
  source: Pick<Doc<"sessions">, "prUrl" | "prState">,
): ThreadWorkPr | null {
  return source.prUrl && source.prState
    ? { url: source.prUrl, state: source.prState }
    : null;
}

/**
 * What Eva already changed from this thread. A coordinator: the tasks it
 * created or messaged from here (`threadTaskIds`). A session or quick task:
 * the commits her thread answers made on the chat's own branch, and its PR.
 */
async function threadWork(
  db: DatabaseReader,
  root: Doc<"messages">,
  replies: readonly Doc<"messages">[],
  session: Doc<"sessions">,
): Promise<ThreadWork[]> {
  if (session.owner.kind === "project") {
    const tasks = await Promise.all(
      (root.threadTaskIds ?? []).map((id) => db.get(id)),
    );
    return tasks.flatMap((task): ThreadWork[] =>
      task
        ? [
            {
              kind: "task",
              ref:
                task.taskNumber !== undefined ? `#${task.taskNumber}` : task._id,
              title: task.title,
              status: task.status,
              summary: firstLine(task.description ?? ""),
              pr: prOf(task),
            },
          ]
        : [],
    );
  }
  const commits = replies.flatMap((row) =>
    row.role === "assistant" &&
    row.beforeSha !== undefined &&
    row.afterSha !== undefined &&
    row.beforeSha !== row.afterSha
      ? [`${row.beforeSha.slice(0, 7)}..${row.afterSha.slice(0, 7)}`]
      : [],
  );
  return commits.length > 0
    ? [{ kind: "branch", commits, pr: prOf(session) }]
    : [];
}

/**
 * The prompt for a thread turn: the whole thread up to the reply that
 * @mentions Eva (`ask`, matched by its text; rows after it, such as a failed
 * answer, are left out), the work she already did from it, and the rules in
 * `threadPrompt`. The first send and every retry build it here.
 */
export async function buildThreadPrompt(
  db: DatabaseReader,
  params: { root: Doc<"messages">; ask: string; session: Doc<"sessions"> },
): Promise<string> {
  const { root, session } = params;
  const replies = await db
    .query("messages")
    .withIndex("by_reply_to", (q) => q.eq("replyTo", root._id))
    .take(MAX_THREAD_REPLIES);
  const posts = replies.filter(isThreadPost);
  const askIndex = posts.findLastIndex(
    (row) => row.role === "user" && row.content === params.ask,
  );
  const askRow = askIndex >= 0 ? posts[askIndex] : undefined;
  const earlier = askRow ? posts.slice(0, askIndex) : posts;
  const names = new Map<Id<"users">, string>();
  const rootPost = await threadPost(db, root, names);
  const replyPosts: ThreadPost[] = [];
  for (const row of earlier) replyPosts.push(await threadPost(db, row, names));
  const ask: ThreadPost = askRow
    ? await threadPost(db, askRow, names)
    : {
        author: { kind: "automated" },
        at: Date.now(),
        text: params.ask,
        attachments: [],
      };
  return threadPrompt({
    surface: session.owner.kind === "project" ? "coordinator" : "session",
    root: rootPost,
    replies: replyPosts,
    ask,
    work: await threadWork(db, root, replies, session),
  });
}

/**
 * Links the thread the coordinator's open turn answers to the project tasks
 * it just created or messaged, so a later reply there shows Eva that work
 * (`threadWork`). A turn outside a thread links nothing.
 */
export async function linkThreadToTasks(
  ctx: MutationCtx,
  chatId: Id<"sessionChats">,
  taskIds: readonly Id<"agentTasks">[],
): Promise<void> {
  const rootId = (await findOpenTurn(ctx, chatId))?.replyTo;
  const root = rootId === undefined ? null : await ctx.db.get(rootId);
  if (!root || taskIds.length === 0) return;
  const existing = root.threadTaskIds ?? [];
  const added = taskIds.filter((id) => !existing.includes(id));
  if (added.length === 0) return;
  await ctx.db.patch(root._id, {
    threadTaskIds: [...existing, ...added].slice(-MAX_THREAD_TASKS),
  });
}

/**
 * Counts a new row into its thread root: the reply count, when the last one
 * landed (`at`, now by default) and, for a person's reply, the avatars shown
 * under the root.
 */
export async function bumpThreadRoot(
  ctx: MutationCtx,
  rootId: Id<"messages">,
  replierId: Id<"users"> | undefined,
  at: number = Date.now(),
): Promise<void> {
  const root = await ctx.db.get(rootId);
  if (!root) return;
  const repliers = replierId
    ? [
        replierId,
        ...(root.replierIds ?? []).filter((id) => id !== replierId),
      ].slice(0, MAX_THREAD_REPLIERS)
    : root.replierIds;
  await ctx.db.patch(rootId, {
    replyCount: (root.replyCount ?? 0) + 1,
    lastReplyAt: Math.max(root.lastReplyAt ?? 0, at),
    ...(repliers ? { replierIds: repliers } : {}),
  });
}

/**
 * Inserts an Eva row that follows the chat's latest turn: an alert, a retry
 * placeholder or a continuation. When that turn answered in a thread, the row
 * joins the thread too, so it does not land in the main chat.
 */
export async function insertTurnFollowUp(
  ctx: MutationCtx,
  row: Omit<WithoutSystemFields<Doc<"messages">>, "replyTo">,
): Promise<{ messageId: Id<"messages">; replyTo?: Id<"messages"> }> {
  const replyTo = (await findLatestTurn(ctx, row.parentId))?.replyTo;
  const messageId = await ctx.db.insert("messages", { ...row, replyTo });
  if (replyTo !== undefined) await bumpThreadRoot(ctx, replyTo, undefined);
  return { messageId, replyTo };
}
