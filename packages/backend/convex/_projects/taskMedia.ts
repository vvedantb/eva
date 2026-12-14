import type { DatabaseReader, MutationCtx } from "../_generated/server";
import type { Doc, Id } from "../_generated/dataModel";
import type { ChatParentId } from "../_validators/tableFields";
import { sessionOwnerTaskId } from "../_sessions/owner";
import { isEntityArchived } from "../numId";
import { undeliveredWakes } from "./coordinatorWake";
import { postTaskReportInCoordinatorChat } from "./exchange";

async function parentSession(
  db: DatabaseReader,
  parentId: ChatParentId,
): Promise<Doc<"sessions"> | null> {
  const chatId = db.normalizeId("sessionChats", parentId);
  if (chatId) {
    const chat = await db.get(chatId);
    return chat ? await db.get(chat.sessionId) : null;
  }
  const sessionId = db.normalizeId("sessions", parentId);
  return sessionId ? await db.get(sessionId) : null;
}

function captureNames(
  ids: ReadonlyArray<Id<"_storage">>,
  names: Doc<"messages">["mediaNames"],
): string {
  return ids.map((id) => names?.[id] ?? "capture").join(", ");
}

/**
 * A project task's reply just got its screenshots and recordings (the
 * eva-capture harvest): show the same stored files in the coordinator chat as
 * a row from the task, and name them on the task's pending turn-end wake so
 * the coordinator knows they exist. Ids only, no copy: no flow deletes
 * message media, so both rows keep resolving.
 */
export async function forwardTaskMediaToCoordinator(
  ctx: MutationCtx,
  params: {
    parentId: ChatParentId;
    mediaStorageIds: ReadonlyArray<Id<"_storage">>;
    mediaNames: Doc<"messages">["mediaNames"];
  },
): Promise<void> {
  if (params.mediaStorageIds.length === 0) return;
  const session = await parentSession(ctx.db, params.parentId);
  const taskId = session ? sessionOwnerTaskId(session) : undefined;
  const task = taskId ? await ctx.db.get(taskId) : null;
  if (!task || task.projectId === undefined || isEntityArchived(task)) return;
  const names = captureNames(params.mediaStorageIds, params.mediaNames);
  const count = params.mediaStorageIds.length;
  await postTaskReportInCoordinatorChat(ctx, {
    task,
    projectId: task.projectId,
    text: `Shared ${count === 1 ? "a capture" : `${count} captures`}: ${names}`,
    media: {
      mediaStorageIds: [...params.mediaStorageIds],
      mediaNames: params.mediaNames,
    },
  });
  const wake = (await undeliveredWakes(ctx.db, task.projectId))
    .filter((row) => row.reason === "turn_end" && row.taskId === task._id)
    .at(-1);
  if (wake) {
    await ctx.db.patch(wake._id, {
      text: `${wake.text} Captures (shown in the project chat): ${names}.`,
    });
  }
}
