import type { DatabaseReader, MutationCtx } from "../_generated/server";
import type { Doc } from "../_generated/dataModel";
import type { TerminalTurnState } from "../_chat/turnLease";
import { sessionOwnerTaskId } from "../_sessions/owner";
import { isEntityArchived } from "../numId";
import { requestCoordinatorWake } from "./coordinatorWake";
import { askFiledDuring } from "./reports";
import { taskLabel } from "./scheduler";

const LAST_REPLY_CHARS = 200;

type PrSummary = { pr: string; ci: string };

/** The task's PR and CI as Eva last stored them. No GitHub call. */
async function taskPrSummary(
  db: DatabaseReader,
  task: Doc<"agentTasks">,
): Promise<PrSummary> {
  const prUrl = task.prUrl;
  const row = prUrl
    ? await db
        .query("pullRequests")
        .withIndex("by_pr_url", (q) => q.eq("prUrl", prUrl))
        .first()
    : null;
  const state = row?.state ?? task.prState;
  if (state === undefined) return { pr: "none", ci: "none" };
  const watched = state === "draft" || state === "open";
  return { pr: state, ci: watched ? (row?.watch?.ciState ?? "none") : "none" };
}

function lastReplyText(reply: Doc<"messages"> | null): string {
  const text = (reply?.content ?? "").replace(/\s+/g, " ").trim();
  if (!text) return "(none)";
  return text.length > LAST_REPLY_CHARS
    ? `${text.slice(0, LAST_REPLY_CHARS)}…`
    : text;
}

/**
 * A project task's chat turn ended (done or error): wake its coordinator in
 * the batch window, with the task's PR and CI state and its reply. No wake
 * for a Stop, for the coordinator's own chat or a task outside a project, or
 * when the turn filed an ask (that ask woke the coordinator). Delivery drops
 * the line when a failed or batch_done wake covers the task.
 */
export async function requestTurnEndWake(
  ctx: MutationCtx,
  turn: Doc<"turns">,
  state: TerminalTurnState,
): Promise<void> {
  if (state === "cancelled" || turn.sessionId === undefined) return;
  const session = await ctx.db.get(turn.sessionId);
  const taskId = session ? sessionOwnerTaskId(session) : undefined;
  const task = taskId ? await ctx.db.get(taskId) : null;
  if (!task || task.projectId === undefined || isEntityArchived(task)) return;
  if (await askFiledDuring(ctx.db, task._id, turn.turnStartedAt)) return;
  const reply =
    turn.placeholderMessageId !== undefined
      ? await ctx.db.get(turn.placeholderMessageId)
      : null;
  const { pr, ci } = await taskPrSummary(ctx.db, task);
  await requestCoordinatorWake(ctx, {
    projectId: task.projectId,
    reason: "turn_end",
    taskId: task._id,
    key: `turn_end:${turn._id}`,
    text: `Task ${taskLabel(task)} (${task._id}) finished a turn${state === "error" ? " with an error" : ""}. PR: ${pr}, CI: ${ci}. Last reply: ${lastReplyText(reply)}`,
  });
}
