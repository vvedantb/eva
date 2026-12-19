import type { Doc } from "../_generated/dataModel";
import type { MutationCtx } from "../_generated/server";
import { chatSourceFieldsForEntityId } from "../_chatSource/helpers";

/** sessions: a project preview's or Manager Ave's `owner` becomes `previewOf` / `aveThreadOf`. */
export async function ownerToMarker(ctx: MutationCtx, session: Doc<"sessions">): Promise<void> {
  const owner = session.owner;
  if (owner === undefined) return;
  await ctx.db.patch(
    session._id,
    owner.kind === "projectPreview"
      ? { previewOf: owner.projectId, owner: undefined }
      : { aveThreadOf: owner.threadId, owner: undefined },
  );
}

/** taskSubscribers: a row that never got its session (its task was deleted) goes. */
export async function clearSubscriberTaskId(ctx: MutationCtx, row: Doc<"taskSubscribers">): Promise<void> {
  if (row.taskId === undefined) return;
  if (row.sessionId === undefined) await ctx.db.delete(row._id);
  else await ctx.db.patch(row._id, { taskId: undefined });
}

type LinkFields = Pick<Doc<"messages">, "coordinatorLink" | "sentToTask" | "systemSender">;

function linkPatch(row: LinkFields): Partial<LinkFields> {
  const patch: Partial<LinkFields> = {};
  if (row.coordinatorLink?.taskId !== undefined) {
    const { taskId: _taskId, ...link } = row.coordinatorLink;
    patch.coordinatorLink = link;
  }
  if (row.sentToTask?.taskId !== undefined) {
    const { taskId: _taskId, ...sent } = row.sentToTask;
    patch.sentToTask = sent;
  }
  if (row.systemSender?.kind === "projectUpdate" && row.systemSender.taskId !== undefined) {
    patch.systemSender = { kind: "projectUpdate", sessionId: row.systemSender.sessionId };
  }
  return patch;
}

/** messages: coordinator links, sent-to copies, project update senders and thread lists lose their task ids. */
export async function clearMessageTaskIds(ctx: MutationCtx, row: Doc<"messages">): Promise<void> {
  const patch: Partial<Doc<"messages">> = linkPatch(row);
  if (row.threadTaskIds !== undefined) patch.threadTaskIds = undefined;
  if (Object.keys(patch).length > 0) await ctx.db.patch(row._id, patch);
}

/** queuedMessages: as messages. */
export async function clearQueuedMessageTaskIds(ctx: MutationCtx, row: Doc<"queuedMessages">): Promise<void> {
  const patch = linkPatch(row);
  if (Object.keys(patch).length > 0) await ctx.db.patch(row._id, patch);
}

type ChatSourced = Pick<Doc<"docs">, "sourceKind" | "sourceTaskId" | "sourceSessionId">;

function sourcePatch(row: ChatSourced): Pick<Doc<"docs">, "sourceKind" | "sourceTaskId"> | null {
  if (row.sourceTaskId === undefined && row.sourceKind !== "task") return null;
  return {
    sourceTaskId: undefined,
    sourceKind: row.sourceSessionId === undefined ? undefined : "session",
  };
}

/** docs, artifacts and chat log entries: a task chat source goes (B14 re-pointed every live one). */
export async function clearSourceTaskId(
  ctx: MutationCtx,
  row: Doc<"docs"> | Doc<"artifacts"> | Doc<"chatLogEntries">,
): Promise<void> {
  const patch = sourcePatch(row);
  if (patch) await ctx.db.patch(row._id, patch);
}

/** feedback: a task chat source is read again from the chat the feedback was left in. */
export async function clearFeedbackTaskId(ctx: MutationCtx, row: Doc<"feedback">): Promise<void> {
  if (row.origin === "external") return;
  const patch = sourcePatch(row);
  if (!patch) return;
  const source = await chatSourceFieldsForEntityId(ctx.db, row.parentId);
  await ctx.db.patch(row._id, { ...patch, ...source });
}

/** githubWebhookEvents: the task id goes. */
export async function clearWebhookEventTaskId(ctx: MutationCtx, row: Doc<"githubWebhookEvents">): Promise<void> {
  if (row.taskId !== undefined) await ctx.db.patch(row._id, { taskId: undefined });
}

/** automationRuns: the created task and each finding's task and duplicate task go. */
export async function clearAutomationRunTaskIds(ctx: MutationCtx, row: Doc<"automationRuns">): Promise<void> {
  const findingsHold = row.findings?.some(
    (f) => f.taskId !== undefined || f.triage?.duplicateOfTaskId !== undefined,
  );
  if (row.createdTaskId === undefined && !findingsHold) return;
  await ctx.db.patch(row._id, {
    createdTaskId: undefined,
    findings: row.findings?.map(({ taskId: _taskId, ...finding }) => {
      if (finding.triage === undefined) return finding;
      const { duplicateOfTaskId: _duplicate, ...triage } = finding.triage;
      return { ...finding, triage };
    }),
  });
}

/** repoEntityCounters: the task number counters go (old task numbers live on as `legacyTaskNumber`). */
export async function dropTaskCounter(ctx: MutationCtx, row: Doc<"repoEntityCounters">): Promise<void> {
  if (row.entityType === "agentTasks") await ctx.db.delete(row._id);
}
