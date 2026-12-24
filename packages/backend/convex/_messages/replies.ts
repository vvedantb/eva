import type { WithoutSystemFields } from "convex/server";
import type { DatabaseReader, MutationCtx } from "../_generated/server";
import type { Doc, Id } from "../_generated/dataModel";
import {
  threadPrompt,
  type ThreadPost,
  type ThreadWork,
  type ThreadWorkPr,
} from "@eva/shared/threadPrompt";
import { readChatPost } from "./chatPost";
import { findLatestTurn, findOpenTurn } from "../_chat/turnStore";
import { isTaskEvent } from "./taskEvents";
import { coordinatorProjectId, loadWorkSessions } from "../_sessions/record";

export const MAX_THREAD_REPLIERS = 3;

export const MAX_THREAD_REPLIES = 500;

const MAX_THREAD_TASKS = 20;

const MAX_TASK_SUMMARY_CHARS = 200;

function isConversationRow(row: Doc<"messages">): boolean {
  return (
    !isTaskEvent(row) && row.isSystemAlert !== true && row.content.trim() !== ""
  );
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

async function threadWork(
  db: DatabaseReader,
  root: Doc<"messages">,
  replies: readonly Doc<"messages">[],
  session: Doc<"sessions">,
): Promise<ThreadWork[]> {
  if (coordinatorProjectId(session) !== undefined) {
    const work = await loadWorkSessions(db, root.threadSessionIds ?? []);
    return work.map((row): ThreadWork => ({
      kind: "task",
      ref: row.numId !== undefined ? `#${row.numId}` : row._id,
      title: row.title,
      status: row.workStatus,
      summary: firstLine(row.description ?? ""),
      pr: prOf(row),
    }));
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

export async function buildThreadPrompt(
  db: DatabaseReader,
  params: { root: Doc<"messages">; ask: string; session: Doc<"sessions"> },
): Promise<string> {
  const { root, session } = params;
  const replies = await db
    .query("messages")
    .withIndex("by_reply_to", (q) => q.eq("replyTo", root._id))
    .take(MAX_THREAD_REPLIES);
  const posts = replies.filter(isConversationRow);
  const askIndex = posts.findLastIndex(
    (row) => row.role === "user" && row.content === params.ask,
  );
  const askRow = askIndex >= 0 ? posts[askIndex] : undefined;
  const earlier = askRow ? posts.slice(0, askIndex) : posts;
  const names = new Map<Id<"users">, string>();
  const rootRow = await readChatPost(db, root, names);
  const rootPost: ThreadPost = root.annotation?.selector
    ? {
        ...rootRow,
        text: `${rootRow.text}\n(Preview comment on ${root.annotation.selector} at ${root.annotation.pagePath})`,
      }
    : rootRow;
  const replyPosts: ThreadPost[] = [];
  for (const row of earlier) replyPosts.push(await readChatPost(db, row, names));
  const ask: ThreadPost = askRow
    ? await readChatPost(db, askRow, names)
    : {
        author: { kind: "automated" },
        at: Date.now(),
        text: params.ask,
        attachments: [],
      };
  return threadPrompt({
    surface: coordinatorProjectId(session) !== undefined ? "coordinator" : "session",
    root: rootPost,
    repliesBeforeAsk: replyPosts,
    ask,
    work: await threadWork(db, root, replies, session),
  });
}

export async function linkThreadToTasks(
  ctx: MutationCtx,
  chatId: Id<"sessionChats">,
  sessionIds: readonly Id<"sessions">[],
): Promise<void> {
  const rootId = (await findOpenTurn(ctx, chatId))?.replyTo;
  const root = rootId === undefined ? null : await ctx.db.get(rootId);
  if (!root || sessionIds.length === 0) return;
  const existing = root.threadSessionIds ?? [];
  const added = sessionIds.filter((id) => !existing.includes(id));
  if (added.length === 0) return;
  await ctx.db.patch(root._id, {
    threadSessionIds: [...existing, ...added].slice(-MAX_THREAD_TASKS),
  });
}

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

/** Undoes one `bumpThreadRoot` for a reply that leaves its thread. */
export async function dropFromThreadCount(
  ctx: MutationCtx,
  rootId: Id<"messages">,
): Promise<void> {
  const root = await ctx.db.get(rootId);
  if (!root) return;
  const left = (root.replyCount ?? 0) - 1;
  await ctx.db.patch(
    rootId,
    left > 0 ? { replyCount: left } : { replyCount: undefined, lastReplyAt: undefined },
  );
}

export async function insertTurnFollowUp(
  ctx: MutationCtx,
  row: Omit<WithoutSystemFields<Doc<"messages">>, "replyTo">,
): Promise<{ messageId: Id<"messages">; replyTo?: Id<"messages"> }> {
  const replyTo = (await findLatestTurn(ctx, row.parentId))?.replyTo;
  const messageId = await ctx.db.insert("messages", { ...row, replyTo });
  if (replyTo !== undefined) await bumpThreadRoot(ctx, replyTo, undefined);
  return { messageId, replyTo };
}
