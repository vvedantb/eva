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
  listProjectTasksForUser,
  normalizeIdOrThrow,
} from "../functions";
import { projectTaskReportFields } from "../validators";
import { isEntityArchived } from "../numId";
import { sessionOwner, findOwnedSession } from "../_sessions/owner";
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
import {
  chatMessageRoute,
  mentionsEva,
  reviewCommentRoute,
} from "@eva/shared";
import { extractMentionedUserIds } from "../_mentions/extractMentionedUserIds";

/** Longest report or ask text kept; the rest is cut. */
export const MAX_TASK_REPORT_CHARS = 4_000;

export async function readTaskReportsInState(
  db: DatabaseReader,
  taskId: Id<"agentTasks">,
  state: Doc<"projectTaskReports">["state"],
): Promise<Doc<"projectTaskReports">[]> {
  return await readAllPages((cursor) =>
    pagedReader(db)
      .query("projectTaskReports")
      .withIndex("by_task_and_state", (q) =>
        q.eq("taskId", taskId).eq("state", state),
      )
      .paginate({ cursor, numItems: READ_PAGE_SIZE }),
  );
}

/** The task's open ask, or null. */
export async function findOpenAsk(
  db: DatabaseReader,
  taskId: Id<"agentTasks">,
): Promise<Doc<"projectTaskReports"> | null> {
  const open = await readTaskReportsInState(db, taskId, "open");
  return open.find((row) => row.kind === "ask") ?? null;
}

/**
 * Whether the task filed an ask (open, answered or closed) at or after
 * `since`, a run's start: that run ended on its question.
 */
export async function askFiledDuring(
  db: DatabaseReader,
  taskId: Id<"agentTasks">,
  since: number,
): Promise<boolean> {
  const rows = await readAllPages((cursor) =>
    pagedReader(db)
      .query("projectTaskReports")
      .withIndex("by_task_and_state", (q) => q.eq("taskId", taskId))
      .paginate({ cursor, numItems: READ_PAGE_SIZE }),
  );
  return rows.some((row) => row.kind === "ask" && row.createdAt >= since);
}

/**
 * Files a child task's report or ask. Refuses a second open ask (rule 5).
 * An ask wakes the coordinator at once (rule 2); a report waits for its next
 * turn.
 */
export async function fileTaskReport(
  ctx: MutationCtx,
  params: {
    task: Doc<"agentTasks">;
    kind: Doc<"projectTaskReports">["kind"];
    text: string;
  },
): Promise<Id<"projectTaskReports">> {
  const { task, kind } = params;
  if (task.projectId === undefined) {
    throw new Error("Only a project's task reports to a coordinator.");
  }
  const text = params.text.trim().slice(0, MAX_TASK_REPORT_CHARS);
  if (!text) throw new Error("A report needs text.");
  if (kind === "ask" && (await findOpenAsk(ctx.db, task._id))) {
    throw new Error(
      "This task already has an open question. Wait for its answer.",
    );
  }
  const reportId = await ctx.db.insert("projectTaskReports", {
    projectId: task.projectId,
    taskId: task._id,
    kind,
    text,
    state: "open",
    createdAt: Date.now(),
  });
  await postTaskReportInCoordinatorChat(ctx, {
    task,
    projectId: task.projectId,
    text,
  });
  if (kind === "ask") {
    await requestCoordinatorWake(ctx, {
      projectId: task.projectId,
      reason: "ask",
      taskId: task._id,
      key: `ask:${reportId}`,
      text: `Task ${taskLabel(task)} (id ${task._id}) asks: ${text}\nAnswer it with send_chat_message to that task. If you cannot, say so here so a person answers.`,
    });
  }
  return reportId;
}

async function answerOpenAsk(
  ctx: MutationCtx,
  taskId: Id<"agentTasks">,
  answeredBy: "coordinator" | Id<"users">,
): Promise<Doc<"projectTaskReports"> | null> {
  const ask = await findOpenAsk(ctx.db, taskId);
  if (!ask) return null;
  await ctx.db.patch(ask._id, {
    state: "answered",
    answeredBy,
    answeredAt: Date.now(),
  });
  return ask;
}

/** Closes every open ask and report of a stopped or cancelled task (rule 7). */
export async function closeTaskReports(
  ctx: MutationCtx,
  taskId: Id<"agentTasks">,
): Promise<void> {
  const open = await readTaskReportsInState(ctx.db, taskId, "open");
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
  task: Doc<"agentTasks">,
): Promise<boolean> {
  if (isEntityArchived(task) || task.status === "cancelled") return false;
  return !(await hasActiveTaskRun(ctx.db, task));
}

async function resumeWithAnswer(
  ctx: MutationCtx,
  task: Doc<"agentTasks">,
  p: {
    userId: Id<"users">;
    answer: string;
    note: string;
    coordinatorLink?: CoordinatorLink;
  },
): Promise<void> {
  try {
    await startTaskRunTurn(ctx, task, {
      userId: p.userId,
      note: p.note,
      displayContent: p.answer,
      sentViaOrchestrator: p.coordinatorLink !== undefined,
      coordinatorLink: p.coordinatorLink,
    });
  } catch (error) {
    console.error(
      `[project-reports] task=${task._id} did not resume: ${errorMessage(error)}`,
    );
  }
}

/**
 * What happened to a person's chat message (`routePersonChatMessage`).
 * - `started`: a project task's run starts with it: it answered the task's
 *   open ask, or it reopened the launched task (`reopenMergedTask`).
 * - `posted`: a quiet comment in a coordinator chat (it `@`-mentions only
 *   teammates): stored, no Eva turn.
 * - `continue`: neither; the caller runs or queues the turn as usual.
 */
export type PersonChatRoute = "started" | "posted" | "continue";

/**
 * A person sent `message` in a session chat. In a child task's chat with an
 * open ask, the message is the answer: the ask closes and the task's next run
 * starts with it. In a launched child task's chat, it reopens the task. In a coordinator's chat, a message for teammates only stays
 * a quiet comment (`chatMessageRoute`); any other message wakes Eva.
 * In a standalone session that is ready for review (prototype, flag
 * `reviewComments`), a message without `@Eva` is a quiet review comment too.
 * `userRow`: what the chat shows for the message when it is stored here (a
 * quiet comment).
 */
export async function routePersonChatMessage(
  ctx: MutationCtx,
  params: {
    context: SessionChatContext;
    userId: Id<"users">;
    message: string;
    userRow: Pick<
      Doc<"messages">,
      "content" | "attachmentStorageIds" | "annotation"
    >;
  },
): Promise<PersonChatRoute> {
  const { chat, session } = params.context;
  const owner = sessionOwner(session);
  const insertUserRow = async (
    reviewComment?: Doc<"messages">["reviewComment"],
  ) => {
    await ctx.db.insert("messages", {
      parentId: chat._id,
      role: "user",
      ...params.userRow,
      timestamp: Date.now(),
      userId: params.userId,
      reviewComment,
    });
  };
  if (
    owner.kind === "standalone" &&
    session.reviewStartedAt !== undefined &&
    reviewCommentRoute(params.message) === "quiet"
  ) {
    await insertUserRow({ label: "discussion" });
    return "posted";
  }
  if (owner.kind === "project") {
    const mentionedPeople = extractMentionedUserIds(
      ctx,
      params.message,
    ).filter((id) => id !== params.userId).length;
    const route = chatMessageRoute({
      mentionsEva: mentionsEva(params.message),
      mentionedPeople,
    });
    if (route === "quiet") {
      await insertUserRow();
      return "posted";
    }
    return "continue";
  }
  if (owner.kind !== "task") return "continue";
  const task = await ctx.db.get(owner.taskId);
  if (!task?.projectId) return "continue";
  if (
    await reopenMergedTask(ctx, task, {
      userId: params.userId,
      message: params.message,
    })
  ) {
    return "started";
  }
  const ask = await findOpenAsk(ctx.db, task._id);
  if (!ask || !(await canResumeAskingTask(ctx, task))) return "continue";
  await answerOpenAsk(ctx, task._id, params.userId);
  await resumeWithAnswer(ctx, task, {
    userId: params.userId,
    answer: params.message,
    note: answerNote(ask, "a person", params.message),
  });
  return "started";
}

/**
 * The coordinator's `send_chat_message` to one of its tasks.
 * - `answered`: the task had an open ask; this message answered it and the
 *   task's next run started (or will, on its next event).
 * - `reopened`: the task's PR had merged; this message reopened it on a new
 *   branch and its next run started (`reopenMergedTask`).
 * - `answered_by_person`: a person answered the task's question after the
 *   coordinator's last finished turn. The message is not sent, so it starts
 *   no second run (rule 4).
 * - `none`: no ask involved; the caller delivers the message as usual.
 */
export const answerAskAsCoordinator = internalMutation({
  args: {
    taskId: v.string(),
    projectId: v.string(),
    userId: v.string(),
    message: v.string(),
  },
  returns: v.union(
    v.literal("answered"),
    v.literal("reopened"),
    v.literal("answered_by_person"),
    v.literal("none"),
  ),
  handler: async (ctx, args) => {
    const taskId = normalizeIdOrThrow(ctx.db, "agentTasks", args.taskId, "Task");
    const userId = normalizeIdOrThrow(ctx.db, "users", args.userId, "User");
    const coordinatorLink = await coordinatorLinkToTask(ctx.db, {
      projectId: args.projectId,
      taskId: args.taskId,
    });
    const task = await ctx.db.get(taskId);
    if (!task) throw new Error("That task is not part of this project.");
    const open = await findOpenAsk(ctx.db, task._id);
    if (open && !(await canResumeAskingTask(ctx, task))) {
      throw new Error(
        "The task cannot start its next run now. Try again in a moment.",
      );
    }
    const ask = open ? await answerOpenAsk(ctx, task._id, "coordinator") : null;
    if (ask) {
      await resumeWithAnswer(ctx, task, {
        userId,
        answer: args.message,
        note: answerNote(ask, "the project coordinator", args.message),
        coordinatorLink,
      });
      return "answered";
    }
    if (
      await reopenMergedTask(ctx, task, {
        userId,
        message: args.message,
        coordinatorLink,
      })
    ) {
      return "reopened";
    }
    const latestAsk = (
      await readTaskReportsInState(ctx.db, task._id, "answered")
    )
      .filter((row) => row.kind === "ask")
      .sort((a, b) => (b.answeredAt ?? 0) - (a.answeredAt ?? 0))[0];
    if (latestAsk && latestAsk.answeredBy !== "coordinator") {
      const coordinator = task.projectId
        ? await findOwnedSession(ctx.db, {
            kind: "project",
            projectId: task.projectId,
          })
        : null;
      if ((latestAsk.answeredAt ?? 0) > (coordinator?.lastTurnFinishedAt ?? 0)) {
        return "answered_by_person";
      }
    }
    return "none";
  },
});

/** `report_to_coordinator`: files a child task's report or ask. */
export const fileReportFromTask = internalMutation({
  args: {
    taskId: v.string(),
    kind: projectTaskReportFields.kind,
    text: v.string(),
  },
  returns: v.id("projectTaskReports"),
  handler: async (ctx, args) => {
    const task = await ctx.db.get(
      normalizeIdOrThrow(ctx.db, "agentTasks", args.taskId, "Task"),
    );
    if (!task || isEntityArchived(task)) throw new Error("Task not found");
    return await fileTaskReport(ctx, {
      task,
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

/**
 * Every report and ask of the project's tasks, newest first, for the task
 * cards. Rows of a task in a repo the caller cannot open are left out.
 */
export const listTaskReports = authQuery({
  args: { projectId: v.id("projects") },
  returns: v.array(reportValidator),
  handler: async (ctx, args) => {
    await getProjectWithAccess(ctx.db, args.projectId, ctx.userId);
    const visible = new Set(
      (await listProjectTasksForUser(ctx.db, args.projectId, ctx.userId))
        .filter((row) => row.canAccess)
        .map((row) => String(row.task._id)),
    );
    const rows = await ctx.db
      .query("projectTaskReports")
      .withIndex("by_project", (q) => q.eq("projectId", args.projectId))
      .order("desc")
      .take(LIST_LIMIT);
    return rows.filter((row) => visible.has(String(row.taskId)));
  },
});
