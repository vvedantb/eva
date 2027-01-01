import type { DatabaseReader, MutationCtx } from "../_generated/server";
import type { Doc, Id } from "../_generated/dataModel";
import { internal } from "../_generated/api";
import { asWorkSession, type WorkSession } from "../_sessions/record";
import { undeliveredWakes } from "./coordinatorWake";
import { postTaskReportInCoordinatorChat } from "./exchange";

const TASK_ROWS_SEARCHED_FOR_REPORT = 20;

async function parentSession(
  db: DatabaseReader,
  parentId: Doc<"messages">["parentId"],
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

async function reportRowSince(
  db: DatabaseReader,
  session: WorkSession,
  since: number,
): Promise<Doc<"messages"> | null> {
  const rows = await db
    .query("messages")
    .withIndex("by_coordinator_session", (q) =>
      q.eq("coordinatorLink.sessionId", session._id),
    )
    .order("desc")
    .take(TASK_ROWS_SEARCHED_FOR_REPORT);
  return (
    rows.find(
      (row) =>
        row._creationTime >= since &&
        row.coordinatorLink?.direction === "to_coordinator" &&
        row.coordinatorLink.projectId === session.projectId,
    ) ?? null
  );
}

async function showCapturesInCoordinatorChat(
  ctx: MutationCtx,
  session: WorkSession,
  projectId: Id<"projects">,
  reply: Doc<"messages">,
  media: {
    mediaStorageIds: ReadonlyArray<Id<"_storage">>;
    mediaNames: Doc<"messages">["mediaNames"];
    mediaChapters: Doc<"messages">["mediaChapters"];
    names: string;
  },
): Promise<void> {
  const report = await reportRowSince(ctx.db, session, reply._creationTime);
  if (report) {
    await ctx.db.patch(report._id, {
      mediaStorageIds: [
        ...(report.mediaStorageIds ?? []),
        ...media.mediaStorageIds,
      ],
      mediaNames: { ...report.mediaNames, ...media.mediaNames },
      mediaChapters: { ...report.mediaChapters, ...media.mediaChapters },
    });
    return;
  }
  const count = media.mediaStorageIds.length;
  await postTaskReportInCoordinatorChat(ctx, {
    session,
    projectId,
    text: `Shared ${count === 1 ? "a capture" : `${count} captures`}: ${media.names}`,
    media: {
      mediaStorageIds: [...media.mediaStorageIds],
      mediaNames: media.mediaNames,
      mediaChapters: media.mediaChapters,
    },
  });
}

/**
 * A project task's sandbox harvested its turn's screenshots and recordings
 * (the eva-capture harvest; it reports even when it found none). The media
 * joins the task's report or ask row from that turn in the coordinator chat,
 * else a row of its own. Then the turn's pending turn-end wake names the
 * captures and stops waiting for them (`captureHold`), so the coordinator
 * reads it only after the media shows. Ids only, no copy: no flow deletes
 * message media, so both rows keep resolving.
 */
export async function forwardTaskMediaToCoordinator(
  ctx: MutationCtx,
  params: {
    reply: Doc<"messages">;
    mediaStorageIds: ReadonlyArray<Id<"_storage">>;
    mediaNames: Doc<"messages">["mediaNames"];
    mediaChapters: Doc<"messages">["mediaChapters"];
  },
): Promise<void> {
  const parent = await parentSession(ctx.db, params.reply.parentId);
  const session = parent ? asWorkSession(parent) : null;
  if (!session || session.projectId === undefined || session.deletedAt !== undefined) return;
  const projectId = session.projectId;
  const names = captureNames(params.mediaStorageIds, params.mediaNames);
  if (params.mediaStorageIds.length > 0) {
    await showCapturesInCoordinatorChat(ctx, session, projectId, params.reply, {
      mediaStorageIds: params.mediaStorageIds,
      mediaNames: params.mediaNames,
      mediaChapters: params.mediaChapters,
      names,
    });
  }
  const wake = (await undeliveredWakes(ctx.db, projectId)).find(
    (row) => row.reason === "turn_end" && row.replyId === params.reply._id,
  );
  if (!wake) return;
  await ctx.db.patch(wake._id, {
    captureHold: undefined,
    ...(params.mediaStorageIds.length > 0
      ? { text: `${wake.text} Captures (shown in the project chat): ${names}.` }
      : {}),
  });
  if (wake.captureHold?.deliveryWaiting) {
    await ctx.scheduler.runAfter(
      0,
      internal._projects.coordinatorWakeDelivery.deliverCoordinatorWakes,
      { projectId },
    );
  }
}
