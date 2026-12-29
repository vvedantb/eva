import { errorMessage } from "@vvedantb/server";
import { LIST_LIMIT, READ_PAGE_SIZE, pagedReader, readAllPages } from "../_shared/readLimits";
import { v } from "convex/values";
import {
  internalMutation,
  type DatabaseReader,
  type MutationCtx,
} from "../_generated/server";
import type { Doc, Id } from "../_generated/dataModel";
import {
  authQuery,
  getProjectWithAccess,
  listProjectTaskRows,
  normalizeIdOrThrow,
} from "../functions";
import { projectTaskReportFields } from "../validators";
import { findCoordinatorSession } from "../_sessions/owner";
import {
  isProjectSession,
  loadWorkSession,
  type WorkSession,
} from "../_sessions/record";
import type { SessionChatContext } from "../_sessionChats/helpers";
import { requestCoordinatorWake } from "./coordinatorWake";
import {
  coordinatorLinkToTask,
  postTaskReportInCoordinatorChat,
  type CoordinatorLink,
} from "./exchange";
import { taskLabel } from "./scheduler";
import { startTaskRunTurn } from "../_agentTasks/taskRunTurn";
import { hasActiveTaskRun } from "../_agentTasks/taskRunStatus";
import { reopenMergedTask } from "../_agentTasks/reopen";

export const MAX_TASK_REPORT_CHARS = 4_000;

export async function readTaskReportsInState(
  db: DatabaseReader,
  sessionId: Id<"sessions">,
  state: Doc<"projectTaskReports">["state"],
): Promise<Doc<"projectTaskReports">[]> {
  return await readAllPages((cursor) =>
    pagedReader(db)
      .query("projectTaskReports")
      .withIndex("by_session_and_state", (q) =>
        q.eq("sessionId", sessionId).eq("state", state),
      )
      .paginate({ cursor, numItems: READ_PAGE_SIZE }),
  );
}

export async function findOpenAsk(
  db: DatabaseReader,
  sessionId: Id<"sessions">,
): Promise<Doc<"projectTaskReports"> | null> {
  const open = await readTaskReportsInState(db, sessionId, "open");
  return open.find((row) => row.kind === "ask") ?? null;
}

export async function askFiledDuring(
  db: DatabaseReader,
  sessionId: Id<"sessions">,
  since: number,
): Promise<boolean> {
  const rows = await readAllPages((cursor) =>
    pagedReader(db)
      .query("projectTaskReports")
      .withIndex("by_session_and_state", (q) => q.eq("sessionId", sessionId))
      .paginate({ cursor, numItems: READ_PAGE_SIZE }),
  );
  return rows.some((row) => row.kind === "ask" && row.createdAt >= since);
}

export async function fileTaskReport(
  ctx: MutationCtx,
  params: {
    session: WorkSession;
    kind: Doc<"projectTaskReports">["kind"];
    text: string;
  },
): Promise<Id<"projectTaskReports">> {
  const { session, kind } = params;
  if (session.projectId === undefined) {
    throw new Error("Only a project's task reports to a coordinator.");
  }
  const text = params.text.trim().slice(0, MAX_TASK_REPORT_CHARS);
  if (!text) throw new Error("A report needs text.");
  if (kind === "ask" && (await findOpenAsk(ctx.db, session._id))) {
    throw new Error(
      "This task already has an open question. Wait for its answer.",
    );
  }
  const reportId = await ctx.db.insert("projectTaskReports", {
    projectId: session.projectId,
    sessionId: session._id,
    kind,
    text,
    state: "open",
    createdAt: Date.now(),
  });
  await postTaskReportInCoordinatorChat(ctx, {
    session,
    projectId: session.projectId,
    text,
  });
  if (kind === "ask") {
    const project = await ctx.db.get(session.projectId);
    if (project) await ctx.db.patch(session._id, { inboxProjectRepoId: project.repoId });
    await requestCoordinatorWake(ctx, {
      projectId: session.projectId,
      reason: "ask",
      sessionId: session._id,
      key: `ask:${reportId}`,
      text: `Task ${taskLabel(session)} (id ${session._id}) asks: ${text}\nAnswer it with send_chat_message to that task. If you cannot, say so here so a person answers.`,
    });
  }
  return reportId;
}

async function answerOpenAsk(
  ctx: MutationCtx,
  session: WorkSession,
  answeredBy: "coordinator" | Id<"users">,
): Promise<Doc<"projectTaskReports"> | null> {
  const ask = await findOpenAsk(ctx.db, session._id);
  if (!ask) return null;
  await ctx.db.patch(ask._id, {
    state: "answered",
    answeredBy,
    answeredAt: Date.now(),
  });
  if (session.inboxProjectRepoId && session.coordinatorRetries === undefined) {
    await ctx.db.patch(session._id, { inboxProjectRepoId: undefined });
  }
  return ask;
}

export async function closeTaskReports(
  ctx: MutationCtx,
  sessionId: Id<"sessions">,
): Promise<void> {
  const open = await readTaskReportsInState(ctx.db, sessionId, "open");
  for (const row of open) await ctx.db.patch(row._id, { state: "closed" });
}

function answerNote(
  ask: Pick<Doc<"projectTaskReports">, "text">,
  from: string,
  answer: string,
): string {
  return `You asked: ${ask.text}\nThe answer from ${from}:\n${answer.trim()}\nGo on with the task.`;
}

async function canResumeAskingTask(
  ctx: MutationCtx,
  session: WorkSession,
): Promise<boolean> {
  if (session.deletedAt !== undefined) return false;
  return !(await hasActiveTaskRun(ctx.db, session));
}

async function resumeWithAnswer(
  ctx: MutationCtx,
  session: WorkSession,
  p: {
    userId: Id<"users">;
    answer: string;
    note: string;
    attachmentStorageIds?: Id<"_storage">[];
    coordinatorLink?: CoordinatorLink;
  },
): Promise<void> {
  try {
    await startTaskRunTurn(ctx, session, {
      userId: p.userId,
      note: p.note,
      displayContent: p.answer,
      attachmentStorageIds: p.attachmentStorageIds,
      sentViaOrchestrator: p.coordinatorLink !== undefined,
      coordinatorLink: p.coordinatorLink,
    });
  } catch (error) {
    console.error(
      `[project-reports] session=${session._id} did not resume: ${errorMessage(error)}`,
    );
  }
}

export type PersonChatRoute = "started" | "continue";

export async function routePersonChatMessage(
  ctx: MutationCtx,
  params: {
    context: SessionChatContext;
    userId: Id<"users">;
    message: string;
    attachmentStorageIds?: Id<"_storage">[];
  },
): Promise<PersonChatRoute> {
  if (!isProjectSession(params.context.session)) return "continue";
  const session = await loadWorkSession(ctx.db, params.context.session._id);
  if (!session?.projectId) return "continue";
  if (
    await reopenMergedTask(ctx, session, {
      userId: params.userId,
      message: params.message,
      attachmentStorageIds: params.attachmentStorageIds,
    })
  ) {
    return "started";
  }
  const ask = await findOpenAsk(ctx.db, session._id);
  if (!ask || !(await canResumeAskingTask(ctx, session))) return "continue";
  await answerOpenAsk(ctx, session, params.userId);
  await resumeWithAnswer(ctx, session, {
    userId: params.userId,
    answer: params.message,
    note: answerNote(ask, "a person", params.message),
    attachmentStorageIds: params.attachmentStorageIds,
  });
  return "started";
}

export const answerAskAsCoordinator = internalMutation({
  args: {
    sessionId: v.string(),
    projectId: v.string(),
    userId: v.string(),
    message: v.string(),
    attachmentStorageIds: v.optional(v.array(v.id("_storage"))),
  },
  returns: v.union(
    v.literal("answered"),
    v.literal("reopened"),
    v.literal("answered_by_person"),
    v.literal("none"),
  ),
  handler: async (ctx, args) => {
    const sessionId = normalizeIdOrThrow(ctx.db, "sessions", args.sessionId, "Session");
    const userId = normalizeIdOrThrow(ctx.db, "users", args.userId, "User");
    const coordinatorLink = await coordinatorLinkToTask(ctx.db, {
      projectId: args.projectId,
      sessionId: args.sessionId,
    });
    const session = await loadWorkSession(ctx.db, sessionId);
    if (!session) throw new Error("That task is not part of this project.");
    const open = await findOpenAsk(ctx.db, session._id);
    if (open && !(await canResumeAskingTask(ctx, session))) {
      throw new Error(
        "The task cannot start its next run now. Try again in a moment.",
      );
    }
    const ask = open ? await answerOpenAsk(ctx, session, "coordinator") : null;
    if (ask) {
      await resumeWithAnswer(ctx, session, {
        userId,
        answer: args.message,
        note: answerNote(ask, "the project coordinator", args.message),
        attachmentStorageIds: args.attachmentStorageIds,
        coordinatorLink,
      });
      return "answered";
    }
    if (
      await reopenMergedTask(ctx, session, {
        userId,
        message: args.message,
        attachmentStorageIds: args.attachmentStorageIds,
        coordinatorLink,
      })
    ) {
      return "reopened";
    }
    const latestAsk = (
      await readTaskReportsInState(ctx.db, session._id, "answered")
    )
      .filter((row) => row.kind === "ask")
      .sort((a, b) => (b.answeredAt ?? 0) - (a.answeredAt ?? 0))[0];
    if (latestAsk && latestAsk.answeredBy !== "coordinator") {
      const coordinator = session.projectId
        ? await findCoordinatorSession(ctx.db, session.projectId)
        : null;
      if ((latestAsk.answeredAt ?? 0) > (coordinator?.lastTurnFinishedAt ?? 0)) {
        return "answered_by_person";
      }
    }
    return "none";
  },
});

export const fileReportFromTask = internalMutation({
  args: {
    sessionId: v.string(),
    kind: projectTaskReportFields.kind,
    text: v.string(),
  },
  returns: v.id("projectTaskReports"),
  handler: async (ctx, args) => {
    const session = await loadWorkSession(
      ctx.db,
      normalizeIdOrThrow(ctx.db, "sessions", args.sessionId, "Session"),
    );
    if (!session || session.deletedAt !== undefined) throw new Error("Task not found");
    return await fileTaskReport(ctx, {
      session,
      kind: args.kind,
      text: args.text,
    });
  },
});

const reportValidator = v.object({
  _id: v.id("projectTaskReports"),
  _creationTime: v.number(),
  ...projectTaskReportFields,
});

export const listTaskReports = authQuery({
  args: { projectId: v.id("projects") },
  returns: v.array(reportValidator),
  handler: async (ctx, args) => {
    await getProjectWithAccess(ctx.db, args.projectId, ctx.userId);
    const rows = await ctx.db
      .query("projectTaskReports")
      .withIndex("by_project", (q) => q.eq("projectId", args.projectId))
      .order("desc")
      .take(LIST_LIMIT);
    const sessionIds = rows.flatMap(row => row.sessionId ? [row.sessionId] : []);
    const tasks = await listProjectTaskRows(ctx.db, args.projectId, ctx.userId, false, sessionIds);
    const visible = new Set(tasks.filter(task => task.canAccess).map(task => task.session._id));
    return rows.filter(
      (row) => row.sessionId !== undefined && visible.has(row.sessionId),
    );
  },
});
