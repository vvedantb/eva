import type { Doc, Id } from "../_generated/dataModel";
import type { DatabaseReader, MutationCtx } from "../_generated/server";
import { allocateNumId } from "../numId";
import { buildTaskBranchName } from "../_git/branchNames";
import { insertSessionRepos } from "../_sessions/insertRepos";
import { resolveSessionBaseBranch } from "../_sessions/baseBranch";
import { taskRecordFields } from "../_sessions/record";

async function primarySessionOfTask(
  db: DatabaseReader,
  taskId: Id<"agentTasks">,
): Promise<Doc<"sessions"> | null> {
  const live = await db
    .query("sessions")
    .withIndex("by_owner_task", (q) => q.eq("owner.taskId", taskId).eq("deletedAt", undefined))
    .first();
  if (live) return live;
  return await db
    .query("sessions")
    .withIndex("by_owner_task", (q) => q.eq("owner.taskId", taskId))
    .order("desc")
    .first();
}

async function insertTaskSession(
  ctx: MutationCtx,
  task: Doc<"agentTasks">,
  repoId: Id<"githubRepos">,
): Promise<Doc<"sessions"> | null> {
  const repo = await ctx.db.get(repoId);
  if (!repo) return null;
  const branchName = task.branchName ?? buildTaskBranchName(task._id);
  const sessionId = await ctx.db.insert("sessions", {
    repoId,
    userId: task.createdBy,
    createdBy: task.createdBy,
    title: task.title,
    status: "closed",
    numId: await allocateNumId(ctx.db, repoId, "sessions"),
    branchName,
    baseBranch: resolveSessionBaseBranch({ baseBranch: task.baseBranch }, repo),
    updatedAt: task.updatedAt,
    workStatus: task.status,
  });
  const linked = await Promise.all(
    (task.linkedRepoIds ?? []).filter((id) => id !== repoId).map((id) => ctx.db.get(id)),
  );
  await insertSessionRepos(
    ctx,
    { sessionId, branchName },
    linked.filter((row) => row !== null),
    true,
  );
  return await ctx.db.get(sessionId);
}

async function convertSession(
  ctx: MutationCtx,
  session: Doc<"sessions">,
  task: Doc<"agentTasks">,
  primary: boolean,
): Promise<void> {
  await ctx.db.patch(session._id, {
    ...taskRecordFields(task, session, undefined),
    legacyTaskNumber: primary ? task.numId : undefined,
    owner: undefined,
    deletedAt: session.deletedAt ?? task.archivedAt,
  });
}

/**
 * Moves one task's record into its session (B14), inserting a session with no
 * sandbox when it has none. Safe to re-run: a moved task has
 * `movedToSessionId`. A task with no repo and no session cannot become a
 * session and is left as is (null).
 */
export async function moveTaskIntoSession(
  ctx: MutationCtx,
  task: Doc<"agentTasks">,
): Promise<Id<"sessions"> | null> {
  if (task.movedToSessionId !== undefined) return task.movedToSessionId;
  const existing = await primarySessionOfTask(ctx.db, task._id);
  const session =
    existing ?? (task.repoId === undefined ? null : await insertTaskSession(ctx, task, task.repoId));
  if (!session) return null;
  await convertSession(ctx, session, task, true);
  await ctx.db.patch(task._id, { movedToSessionId: session._id });
  if (task.mergedIntoTaskId !== undefined) {
    const target = await ctx.db.get(task.mergedIntoTaskId);
    const mergedIntoSessionId = target ? await moveTaskIntoSession(ctx, target) : null;
    if (mergedIntoSessionId) await ctx.db.patch(session._id, { mergedIntoSessionId });
  }
  return session._id;
}

/**
 * The sessions pass: a coordinator chat gets `coordinatorOf`; a work session
 * still in the old shape (a second session of a moved task, or one whose task
 * is gone) gets its record and loses `owner`.
 */
export async function migrateSessionRow(
  ctx: MutationCtx,
  session: Doc<"sessions">,
): Promise<void> {
  const owner = session.owner;
  if (owner === undefined) return;
  if (owner.kind === "project") {
    await ctx.db.patch(session._id, { coordinatorOf: owner.projectId, owner: undefined });
    return;
  }
  if (owner.kind !== "standalone" && owner.kind !== "task") return;
  const task = await ctx.db.get(owner.taskId);
  if (task && task.movedToSessionId === undefined) await moveTaskIntoSession(ctx, task);
  const fresh = await ctx.db.get(session._id);
  if (!fresh || fresh.owner === undefined) return;
  if (task) {
    await convertSession(ctx, fresh, task, false);
    return;
  }
  await ctx.db.patch(session._id, {
    workStatus: "cancelled",
    owner: undefined,
    deletedAt: fresh.deletedAt ?? Date.now(),
  });
}

/** The session a moved task's id now points to; undefined while the task has not moved. */
export async function movedSessionId(
  db: DatabaseReader,
  taskId: Id<"agentTasks">,
): Promise<Id<"sessions"> | undefined> {
  return (await db.get(taskId))?.movedToSessionId;
}

/** Re-points a chat parent id that names a task to that task's session. */
export async function repointParentId(
  db: DatabaseReader,
  parentId: string,
): Promise<Id<"sessions"> | undefined> {
  const taskId = db.normalizeId("agentTasks", parentId);
  return taskId === null ? undefined : await movedSessionId(db, taskId);
}

async function repointTaskIds(
  db: DatabaseReader,
  taskIds: readonly Id<"agentTasks">[],
): Promise<Id<"sessions">[] | null> {
  const ids = await Promise.all(taskIds.map((id) => movedSessionId(db, id)));
  const sessionIds = ids.filter((id) => id !== undefined);
  return sessionIds.length === ids.length ? sessionIds : null;
}

/** pullRequests: a task-owned row becomes session-owned; a project row drops its unused task id. */
export async function repointPullRequest(ctx: MutationCtx, pr: Doc<"pullRequests">): Promise<void> {
  if (pr.owner.kind === "project" && pr.owner.taskId !== undefined) {
    await ctx.db.patch(pr._id, { owner: { kind: "project", projectId: pr.owner.projectId } });
    return;
  }
  if (pr.owner.kind !== "task") return;
  const sessionId = await movedSessionId(ctx.db, pr.owner.taskId);
  if (sessionId) await ctx.db.patch(pr._id, { owner: { kind: "session", sessionId } });
}

/** taskSubscribers: one row per session and user; a duplicate made after the deploy wins. */
export async function repointSubscriber(ctx: MutationCtx, row: Doc<"taskSubscribers">): Promise<void> {
  if (row.taskId === undefined) return;
  const sessionId = await movedSessionId(ctx.db, row.taskId);
  if (!sessionId) return;
  const existing = await ctx.db
    .query("taskSubscribers")
    .withIndex("by_session_and_user", (q) => q.eq("sessionId", sessionId).eq("userId", row.userId))
    .first();
  if (existing) await ctx.db.delete(row._id);
  else await ctx.db.patch(row._id, { taskId: undefined, sessionId });
}

/** taskRuns: re-pointed to the session. */
export async function repointTaskRun(ctx: MutationCtx, row: Doc<"taskRuns">): Promise<void> {
  if (row.taskId === undefined) return;
  const sessionId = await movedSessionId(ctx.db, row.taskId);
  if (sessionId) await ctx.db.patch(row._id, { taskId: undefined, sessionId });
}

/** agentTaskRunSummaries: one per session; a summary made after the deploy keeps the later start. */
export async function repointRunSummary(ctx: MutationCtx, row: Doc<"agentTaskRunSummaries">): Promise<void> {
  if (row.taskId === undefined) return;
  const sessionId = await movedSessionId(ctx.db, row.taskId);
  if (!sessionId) return;
  const existing = await ctx.db
    .query("agentTaskRunSummaries")
    .withIndex("by_session", (q) => q.eq("sessionId", sessionId))
    .first();
  if (!existing) {
    await ctx.db.patch(row._id, { taskId: undefined, sessionId });
    return;
  }
  const later = Math.max(existing.lastRunStartedAt ?? 0, row.lastRunStartedAt ?? 0);
  if (later > 0) await ctx.db.patch(existing._id, { lastRunStartedAt: later });
  await ctx.db.delete(row._id);
}

/** projectTaskReports: re-pointed to the session. */
export async function repointReport(ctx: MutationCtx, row: Doc<"projectTaskReports">): Promise<void> {
  if (row.taskId === undefined) return;
  const sessionId = await movedSessionId(ctx.db, row.taskId);
  if (sessionId) await ctx.db.patch(row._id, { taskId: undefined, sessionId });
}

/** projectTaskBatches: every task id becomes its session id, or the row waits for the next run. */
export async function repointBatch(ctx: MutationCtx, row: Doc<"projectTaskBatches">): Promise<void> {
  if (row.taskIds === undefined) return;
  const sessionIds = await repointTaskIds(ctx.db, row.taskIds);
  if (sessionIds) {
    await ctx.db.patch(row._id, {
      taskIds: undefined,
      sessionIds: [...(row.sessionIds ?? []), ...sessionIds],
    });
  }
}

/** projectCoordinatorWakes: re-pointed to the session. */
export async function repointWake(ctx: MutationCtx, row: Doc<"projectCoordinatorWakes">): Promise<void> {
  if (row.taskId === undefined) return;
  const sessionId = await movedSessionId(ctx.db, row.taskId);
  if (sessionId) await ctx.db.patch(row._id, { taskId: undefined, sessionId });
}

/** githubWebhookEvents: re-pointed to the session. */
export async function repointWebhookEvent(ctx: MutationCtx, row: Doc<"githubWebhookEvents">): Promise<void> {
  if (row.taskId === undefined) return;
  const sessionId = await movedSessionId(ctx.db, row.taskId);
  if (sessionId) await ctx.db.patch(row._id, { taskId: undefined, sessionId });
}

/** messages: coordinator links, sent-to copies, project update senders and thread task lists. */
export async function repointMessage(ctx: MutationCtx, row: Doc<"messages">): Promise<void> {
  const { coordinatorLink, sentToTask, systemSender, threadTaskIds } = row;
  const patch: Partial<Doc<"messages">> = {};
  if (coordinatorLink?.taskId !== undefined) {
    const sessionId = await movedSessionId(ctx.db, coordinatorLink.taskId);
    if (sessionId) patch.coordinatorLink = { projectId: coordinatorLink.projectId, sessionId, direction: coordinatorLink.direction };
  }
  if (sentToTask?.taskId !== undefined) {
    const sessionId = await movedSessionId(ctx.db, sentToTask.taskId);
    if (sessionId) patch.sentToTask = { projectId: sentToTask.projectId, sessionId };
  }
  if (systemSender?.kind === "projectUpdate" && systemSender.taskId !== undefined) {
    const sessionId = await movedSessionId(ctx.db, systemSender.taskId);
    if (sessionId) patch.systemSender = { kind: "projectUpdate", sessionId };
  }
  if (threadTaskIds !== undefined) {
    const sessionIds = await repointTaskIds(ctx.db, threadTaskIds);
    if (sessionIds) {
      patch.threadTaskIds = undefined;
      patch.threadSessionIds = [...(row.threadSessionIds ?? []), ...sessionIds];
    }
  }
  if (Object.keys(patch).length > 0) await ctx.db.patch(row._id, patch);
}

type ChatSourced = Pick<Doc<"docs">, "sourceKind" | "sourceTaskId" | "sourceSessionId">;

async function chatSourcePatch(
  db: DatabaseReader,
  row: ChatSourced,
): Promise<Pick<Doc<"docs">, "sourceKind" | "sourceTaskId" | "sourceSessionId"> | null> {
  if (row.sourceTaskId === undefined) return null;
  const sessionId = await movedSessionId(db, row.sourceTaskId);
  if (!sessionId) return null;
  return { sourceKind: "session", sourceTaskId: undefined, sourceSessionId: sessionId };
}

/** docs: the chat source and chat parent of a task chat's doc name the session. */
export async function repointDoc(ctx: MutationCtx, row: Doc<"docs">): Promise<void> {
  const source = await chatSourcePatch(ctx.db, row);
  if (source) await ctx.db.patch(row._id, source);
}

/** artifacts: as docs, plus a chat parent that names the task. */
export async function repointArtifact(ctx: MutationCtx, row: Doc<"artifacts">): Promise<void> {
  const source = await chatSourcePatch(ctx.db, row);
  const parent = row.chatParentId === undefined ? undefined : await repointParentId(ctx.db, row.chatParentId);
  if (source || parent) {
    await ctx.db.patch(row._id, { ...source, ...(parent ? { chatParentId: parent } : {}) });
  }
}

/** chatLogEntries: as docs. */
export async function repointChatLogEntry(ctx: MutationCtx, row: Doc<"chatLogEntries">): Promise<void> {
  const source = await chatSourcePatch(ctx.db, row);
  if (source) await ctx.db.patch(row._id, source);
}

/** sessionProposals: a proposal made in a task chat belongs to the session. */
export async function repointProposal(ctx: MutationCtx, row: Doc<"sessionProposals">): Promise<void> {
  const parentId = await repointParentId(ctx.db, row.parentId);
  if (parentId) await ctx.db.patch(row._id, { parentId });
}

/** previewToolCalls: as proposals. */
export async function repointPreviewToolCall(ctx: MutationCtx, row: Doc<"previewToolCalls">): Promise<void> {
  const parentId = await repointParentId(ctx.db, row.parentId);
  if (parentId) await ctx.db.patch(row._id, { parentId });
}

/**
 * chatReads: one per user and session; a read made after the deploy keeps the
 * later times. A project session is its own inbox row now (it was the task's),
 * so its read is never nested; `rank` is `chatReads.inboxRank`.
 */
export async function repointChatRead(
  ctx: MutationCtx,
  row: Doc<"chatReads">,
  rank: (session: Doc<"sessions">) => number,
): Promise<void> {
  const parentId = (await repointParentId(ctx.db, row.parentId)) ?? ctx.db.normalizeId("sessions", row.parentId);
  const session = parentId ? await ctx.db.get(parentId) : null;
  if (!parentId || !session || session.workStatus === undefined) return;
  const unnested = { inboxNested: undefined, inboxRank: rank(session) };
  if (parentId === row.parentId) {
    if (row.inboxNested) await ctx.db.patch(row._id, unnested);
    return;
  }
  const existing = await ctx.db
    .query("chatReads")
    .withIndex("by_user_parent", (q) => q.eq("userId", row.userId).eq("parentId", parentId))
    .first();
  if (!existing) {
    await ctx.db.patch(row._id, { parentId, ...unnested });
    return;
  }
  await ctx.db.patch(existing._id, {
    lastReadAt: Math.max(existing.lastReadAt, row.lastReadAt),
    lastVisitedAt: existing.lastVisitedAt ?? row.lastVisitedAt,
    ...unnested,
  });
  await ctx.db.delete(row._id);
}

/** notifications: a `chatTarget` that names a task names its session. */
export async function repointNotification(ctx: MutationCtx, row: Doc<"notifications">): Promise<void> {
  if (row.chatTarget === undefined) return;
  const sessionId = await repointParentId(ctx.db, row.chatTarget);
  if (sessionId) await ctx.db.patch(row._id, { chatTarget: String(sessionId) });
}

/** routedThreads: a thread whose source is a task has the session as its source. */
export async function repointRoutedThread(ctx: MutationCtx, row: Doc<"routedThreads">): Promise<void> {
  if (row.sourceKind !== "task") return;
  const sessionId = await repointParentId(ctx.db, row.sourceId);
  if (!sessionId) return;
  const session = await ctx.db.get(sessionId);
  await ctx.db.patch(row._id, {
    sourceKind: "session",
    sourceId: String(sessionId),
    sourceNumId: session?.numId ?? row.sourceNumId,
  });
}

/** automationRuns: the created task and each finding's task and duplicate (with its number) name sessions. */
export async function repointAutomationRun(ctx: MutationCtx, row: Doc<"automationRuns">): Promise<void> {
  const patch: Partial<Doc<"automationRuns">> = {};
  if (row.createdTaskId !== undefined) {
    const sessionId = await movedSessionId(ctx.db, row.createdTaskId);
    if (sessionId) {
      patch.createdTaskId = undefined;
      patch.createdSessionId = sessionId;
    }
  }
  if (row.findings?.some((f) => f.taskId !== undefined || f.triage?.duplicateOfTaskId !== undefined)) {
    patch.findings = await Promise.all(
      row.findings.map(async (finding) => {
        const sessionId = finding.taskId === undefined ? undefined : await movedSessionId(ctx.db, finding.taskId);
        const duplicateId = finding.triage?.duplicateOfTaskId;
        const duplicateOfSessionId = duplicateId === undefined ? undefined : await movedSessionId(ctx.db, duplicateId);
        const duplicate = duplicateOfSessionId ? await ctx.db.get(duplicateOfSessionId) : null;
        return {
          ...finding,
          ...(sessionId ? { taskId: undefined, sessionId } : {}),
          ...(finding.triage && duplicateOfSessionId
            ? {
                triage: {
                  ...finding.triage,
                  duplicateOfTaskId: undefined,
                  duplicateOfSessionId,
                  duplicateOfNumId: duplicate?.numId ?? finding.triage.duplicateOfNumId,
                },
              }
            : {}),
        };
      }),
    );
  }
  if (Object.keys(patch).length > 0) await ctx.db.patch(row._id, patch);
}

/** evaluationReports: each issue's fix task names its session. */
export async function repointEvaluationReport(ctx: MutationCtx, row: Doc<"evaluationReports">): Promise<void> {
  if (!row.issues?.some((issue) => issue.taskId !== undefined)) return;
  const issues = await Promise.all(
    row.issues.map(async (issue) => {
      const sessionId = issue.taskId === undefined ? undefined : await movedSessionId(ctx.db, issue.taskId);
      return sessionId ? { ...issue, taskId: undefined, sessionId } : issue;
    }),
  );
  await ctx.db.patch(row._id, { issues });
}

