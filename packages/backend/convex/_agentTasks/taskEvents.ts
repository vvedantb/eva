import type { Infer } from "convex/values";
import type { Id } from "../_generated/dataModel";
import type { DatabaseReader, MutationCtx } from "../_generated/server";
import type { prOwnerValidator, taskEventValidator } from "../validators";
import type { ChatParentId } from "../_validators/tableFields";
import { resolveChatParent } from "../_chat/chatParent";
import { findMainChat } from "../_sessionChats/helpers";
import { shouldCoalesceTaskEvent } from "./taskEventCoalesce";

type TaskEvent = Infer<typeof taskEventValidator>;
type PrOwner = Infer<typeof prOwnerValidator>;

export type TaskEventSource =
  | { kind: "person"; userId: Id<"users"> }
  | { kind: "auto" };

export type TaskFieldChange = {
  field: TaskEvent["field"];
  oldValue: string | undefined;
  newValue: string | undefined;
};

async function taskChatId(
  db: DatabaseReader,
  sessionId: Id<"sessions">,
): Promise<Id<"sessionChats"> | null> {
  return (await findMainChat(db, sessionId))?._id ?? null;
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
  chatId: ChatParentId,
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

/** Writes "PR #12 merged" into the chat that owns the PR. Each step keeps its own line. */
export async function logPrEvent(
  ctx: MutationCtx,
  owner: PrOwner,
  prNumber: number,
  change: "opened" | "reopened" | "merged" | "closed",
): Promise<void> {
  const chatId = await resolveChatParent(
    ctx.db,
    owner.kind,
    owner.kind === "session" ? owner.sessionId : owner.projectId,
  );
  if (chatId === null) return;
  await insertTaskEvent(ctx, chatId, { field: "pr", oldValue: `#${prNumber}`, newValue: change }, Date.now());
}

/** Writes a record change into the session's main chat, folding quick repeats by one person. */
export async function logTaskEvent(
  ctx: MutationCtx,
  sessionId: Id<"sessions">,
  source: TaskEventSource,
  change: TaskFieldChange,
): Promise<void> {
  if (source.kind === "auto") return;
  if (change.oldValue === change.newValue) return;
  const chatId = await taskChatId(ctx.db, sessionId);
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
