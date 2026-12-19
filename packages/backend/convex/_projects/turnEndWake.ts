import type { DatabaseReader, MutationCtx } from "../_generated/server";
import type { Doc } from "../_generated/dataModel";
import type { TerminalTurnState } from "../_chat/turnLease";
import { isStallError } from "../_chat/stallRetry";
import { sessionOwnerTaskId } from "../_sessions/owner";
import { isEntityArchived } from "../numId";
import { CAPTURE_HOLD_MS, requestCoordinatorWake } from "./coordinatorWake";
import { askFiledDuring } from "./reports";
import { taskLabel } from "./scheduler";

const LAST_REPLY_CHARS = 200;

type PrSummary = { pr: string; ci: string };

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

function turnEndWakeText(
  label: string,
  turn: Pick<Doc<"turns">, "error">,
  state: "done" | "error",
  reply: Doc<"messages"> | null,
  { pr, ci }: PrSummary,
): string {
  const lastReply = lastReplyText(reply);
  const where = `PR: ${pr}, CI: ${ci}.`;
  if (state === "done") {
    return `Task ${label} finished a turn. ${where} Last reply: ${lastReply}`;
  }
  const outcome = isStallError(turn.error)
    ? "stalled"
    : "finished a turn with an error";
  const replyPart = lastReply === "(none)" ? "" : ` Last reply: ${lastReply}`;
  return `Task ${label} ${outcome}. Error: ${turn.error ?? "no error text"} ${where}${replyPart}`;
}

/**
 * A project task's chat turn ended (done or error): wake its coordinator in
 * the batch window, with the task's PR and CI state and its reply. No wake
 * for a Stop, for the coordinator's own chat or a task outside a project, or
 * when the turn filed an ask (that ask woke the coordinator). Delivery drops
 * the line when a failed or batch_done wake covers the task, and holds it
 * until the sandbox reports the turn's captures (`forwardTaskMediaToCoordinator`).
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
  await requestCoordinatorWake(ctx, {
    projectId: task.projectId,
    reason: "turn_end",
    taskId: task._id,
    key: `turn_end:${turn._id}`,
    text: turnEndWakeText(
      `${taskLabel(task)} (${task._id})`,
      turn,
      state,
      reply,
      await taskPrSummary(ctx.db, task),
    ),
    captureHold: {
      until: Date.now() + CAPTURE_HOLD_MS,
      deliveryWaiting: false,
    },
  });
}
