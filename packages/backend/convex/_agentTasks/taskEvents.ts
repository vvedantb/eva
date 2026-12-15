import type { Infer } from "convex/values";
import type { Doc, Id } from "../_generated/dataModel";
import type { DatabaseReader, MutationCtx } from "../_generated/server";
import type { taskEventValidator } from "../validators";
import { findWorkSession } from "../_sessions/owner";
import { findMainChat } from "../_sessionChats/helpers";
import { shouldCoalesceTaskEvent } from "./taskEventCoalesce";

type TaskEvent = Infer<typeof taskEventValidator>;

/**
 * Who changed a task field. Every caller of `logTaskEvent` says which:
 * - `person`: someone edited the task; the chat shows "<name> changed …".
 * - `pr`: GitHub merged or closed the PR; the line has no actor.
 * - `auto`: a run moved the status. Nothing is written, because the chat
 *   already shows the run.
 */
export type TaskEventSource =
  | { kind: "person"; userId: Id<"users"> }
  | { kind: "pr" }
  | { kind: "auto" };

/** One field change: the field and its value before and after. */
export type TaskFieldChange = {
  field: TaskEvent["field"];
  oldValue: string | undefined;
  newValue: string | undefined;
};

async function taskChatId(
  db: DatabaseReader,
  taskId: Id<"agentTasks">,
): Promise<Id<"sessionChats"> | null> {
  const session = await findWorkSession(db, { _id: taskId });
  if (!session) return null;
  return (await findMainChat(db, session._id))?._id ?? null;
}

function taskEventOf(
  change: TaskFieldChange,
  actorId: Id<"users"> | undefined,
): TaskEvent {
  return {
    field: change.field,
    ...(change.oldValue === undefined ? {} : { oldValue: change.oldValue }),
    ...(change.newValue === undefined ? {} : { newValue: change.newValue }),
    ...(actorId === undefined ? {} : { actorId }),
  };
}

async function insertTaskEvent(
  ctx: MutationCtx,
  chatId: Id<"sessionChats">,
  taskEvent: TaskEvent,
  timestamp: number,
): Promise<void> {
  await ctx.db.insert("messages", {
    parentId: chatId,
    role: "user",
    content: "",
    timestamp,
    taskEvent,
  });
}

/**
 * Writes a task field change into the task's main chat as an event line.
 * No line when nothing changed, for `auto` changes, or when the task has no
 * chat yet (no session is made for it). Edits of the same field by the same
 * person within `TASK_EVENT_COALESCE_MS` merge into the last line, but only
 * while that line is still the newest row of the chat; a merge that returns
 * the field to where it started removes the line.
 */
export async function logTaskEvent(
  ctx: MutationCtx,
  taskId: Id<"agentTasks">,
  source: TaskEventSource,
  change: TaskFieldChange,
): Promise<void> {
  if (source.kind === "auto") return;
  if (change.oldValue === change.newValue) return;
  const chatId = await taskChatId(ctx.db, taskId);
  if (!chatId) return;

  const actorId = source.kind === "person" ? source.userId : undefined;
  const now = Date.now();
  const newest = await ctx.db
    .query("messages")
    .withIndex("by_parent", (q) => q.eq("parentId", chatId))
    .order("desc")
    .first();
  const last = newest?.taskEvent;
  if (
    newest &&
    last &&
    shouldCoalesceTaskEvent(
      { field: last.field, actorId: last.actorId, at: newest.timestamp },
      { field: change.field, actorId, now },
    )
  ) {
    if (last.oldValue === change.newValue) {
      await ctx.db.delete(newest._id);
      return;
    }
    await ctx.db.patch(newest._id, {
      timestamp: now,
      taskEvent: taskEventOf(
        { ...change, oldValue: last.oldValue },
        last.actorId,
      ),
    });
    return;
  }
  await insertTaskEvent(ctx, chatId, taskEventOf(change, actorId), now);
}

/**
 * Copies one `taskActivity` row into its task's chat as an event line at the
 * row's own time, then marks it, so a re-run skips it. Skips a status change
 * with no person (a run moved it; such changes are not shown) and a task
 * with no chat. True when it copied. For `dataMigrations:taskActivityToChat`.
 */
export async function copyTaskActivityToChat(
  ctx: MutationCtx,
  row: Doc<"taskActivity">,
): Promise<boolean> {
  if (row.movedToChat === true) return false;
  if (row.field === "status" && row.userId === undefined) return false;
  const chatId = await taskChatId(ctx.db, row.taskId);
  if (!chatId) return false;
  await insertTaskEvent(
    ctx,
    chatId,
    taskEventOf(
      { field: row.field, oldValue: row.oldValue, newValue: row.newValue },
      row.userId,
    ),
    row.createdAt,
  );
  await ctx.db.patch(row._id, { movedToChat: true });
  return true;
}
