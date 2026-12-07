import { v } from "convex/values";
import type { Doc, Id } from "../_generated/dataModel";
import type { DatabaseReader, MutationCtx } from "../_generated/server";
import { entityHref } from "@eva/shared";
import {
  authMutation,
  authQuery,
  getProjectWithAccess,
  hasRepoAccess,
  getSessionWithAccess,
  onProjectTasksChanged,
} from "../functions";
import { allocateNumId, isEntityArchived, isEntityDeleted } from "../numId";
import { READ_PAGE_SIZE, pagedReader, readAllPages } from "../_shared/readLimits";
import { buildSessionBranchName } from "../_git/branchNames";
import { createTaskRunSummary } from "../_agentTasks/runSummary";
import { maxTaskNumberOf } from "../_agentTasks/updateTask";
import { ensureSubscribed } from "../taskSubscribers";
import { findMainChat } from "../_sessionChats/helpers";
import { findOpenTurn } from "../_chat/turnStore";
import { requestCoordinatorWake } from "../_projects/coordinatorWake";
import {
  listOwnerPullRequests,
  syncOwnerPrSummary,
} from "../_pullRequests/store";
import { assertStandaloneSession } from "./owner";
import { leaveSessionGroup } from "./groups";

/** Longest first message copied into the new task's description. */
const DESCRIPTION_LIMIT = 4000;

/**
 * The status a session's work has reached, as a task status. Never `todo`: an
 * approved To Do task is started by the project's scheduler, and a running
 * agent must not start over on work that is already done. No PR or a draft
 * one is work in progress; an open PR waits for review; a merged one is done.
 */
export function addedTaskStatus(
  prState: Doc<"sessions">["prState"],
): Doc<"agentTasks">["status"] {
  if (prState === "merged") return "done";
  if (prState === "open") return "code_review";
  return "in_progress";
}

/** The rows that name the session as the chat they came from (Documents, Artifacts, the Log). */
async function moveChatSourceRows(
  ctx: MutationCtx,
  sessionId: Id<"sessions">,
  taskId: Id<"agentTasks">,
): Promise<void> {
  const moved: Pick<Doc<"docs">, "sourceKind" | "sourceTaskId" | "sourceSessionId"> = {
    sourceKind: "task",
    sourceTaskId: taskId,
    sourceSessionId: undefined,
  };
  const [docs, artifacts, logEntries] = await Promise.all([
    readAllPages((cursor) =>
      pagedReader(ctx.db)
        .query("docs")
        .withIndex("by_source_session", (q) => q.eq("sourceSessionId", sessionId))
        .paginate({ cursor, numItems: READ_PAGE_SIZE }),
    ),
    readAllPages((cursor) =>
      pagedReader(ctx.db)
        .query("artifacts")
        .withIndex("by_source_session", (q) => q.eq("sourceSessionId", sessionId))
        .paginate({ cursor, numItems: READ_PAGE_SIZE }),
    ),
    readAllPages((cursor) =>
      pagedReader(ctx.db)
        .query("chatLogEntries")
        .withIndex("by_source_session", (q) => q.eq("sourceSessionId", sessionId))
        .paginate({ cursor, numItems: READ_PAGE_SIZE }),
    ),
  ]);
  for (const row of docs) await ctx.db.patch(row._id, moved);
  for (const row of artifacts) await ctx.db.patch(row._id, moved);
  for (const row of logEntries) await ctx.db.patch(row._id, moved);
}

/** The first message a person sent in the chat, for the task's description. */
async function firstPersonMessage(
  ctx: MutationCtx,
  chatId: Id<"sessionChats">,
): Promise<string | undefined> {
  const first = await ctx.db
    .query("messages")
    .withIndex("by_parent_and_role", (q) =>
      q.eq("parentId", chatId).eq("role", "user"),
    )
    .first();
  const text = first?.content?.trim();
  if (!text) return undefined;
  return text.length > DESCRIPTION_LIMIT
    ? `${text.slice(0, DESCRIPTION_LIMIT - 1).trimEnd()}…`
    : text;
}

/**
 * Makes a standalone session a task of a project in the same repo. The
 * session keeps its chat, branch, sandbox and PR: a task row is created and
 * becomes the session's owner, the session's own PR rows and Documents move to
 * the task, and the project's coordinator is told. Only the session's creator
 * or an admin can do it, and not while a turn runs (a running turn read the
 * old owner when it started).
 */
export const addToProject = authMutation({
  args: {
    sessionId: v.id("sessions"),
    projectId: v.id("projects"),
  },
  returns: v.object({
    taskId: v.id("agentTasks"),
    /** The task's tab on the project page. */
    href: v.union(v.string(), v.null()),
  }),
  handler: async (ctx, args) => {
    const [session, project, user] = await Promise.all([
      getSessionWithAccess(ctx.db, args.sessionId, ctx.userId),
      getProjectWithAccess(ctx.db, args.projectId, ctx.userId),
      ctx.db.get(ctx.userId),
    ]);
    assertStandaloneSession(session, "be added to a project");
    const creator = session.createdBy ?? session.userId;
    if (creator !== ctx.userId && user?.isAdmin !== true) {
      throw new Error("Only the session's creator can add it to a project.");
    }
    if (isEntityDeleted(session) || session.archive !== undefined) {
      throw new Error("Unarchive the session first.");
    }
    if (isEntityArchived(project)) {
      throw new Error("That project is archived.");
    }
    if (project.repoId !== session.repoId) {
      throw new Error("The project must be in the session's repo.");
    }
    const chat = await findMainChat(ctx.db, session._id);
    const [chatTurn, sessionTurn] = await Promise.all([
      chat ? findOpenTurn(ctx, chat._id) : null,
      findOpenTurn(ctx, session._id),
    ]);
    if (chatTurn !== null || sessionTurn !== null) {
      throw new Error("Stop the running reply first, then add the session.");
    }

    const [projectTasks, linkedRepos, description, taskNumId] =
      await Promise.all([
        readAllPages((cursor) =>
          pagedReader(ctx.db)
            .query("agentTasks")
            .withIndex("by_project", (q) => q.eq("projectId", project._id))
            .paginate({ cursor, numItems: READ_PAGE_SIZE }),
        ),
        readAllPages((cursor) =>
          pagedReader(ctx.db)
            .query("sessionRepos")
            .withIndex("by_session", (q) => q.eq("sessionId", session._id))
            .paginate({ cursor, numItems: READ_PAGE_SIZE }),
        ),
        chat ? firstPersonMessage(ctx, chat._id) : undefined,
        allocateNumId(ctx.db, session.repoId, "agentTasks"),
      ]);
    const now = Date.now();
    const linkedRepoIds = [...new Set(linkedRepos.map((row) => row.repoId))];
    const taskId = await ctx.db.insert("agentTasks", {
      title: session.title,
      description: description ?? session.title,
      repoId: session.repoId,
      ...(linkedRepoIds.length > 0 ? { linkedRepoIds } : {}),
      status: addedTaskStatus(session.prState),
      createdAt: now,
      updatedAt: now,
      createdBy: creator,
      baseBranch: session.baseBranch ?? project.baseBranch,
      // The session's branch stays the work branch: its PR is already on it.
      branchName: session.branchName ?? buildSessionBranchName(session._id),
      projectId: project._id,
      taskNumber: maxTaskNumberOf(projectTasks) + 1,
      approvedAt: now,
      numId: taskNumId,
    });
    await createTaskRunSummary(ctx, taskId, session.repoId);
    await ensureSubscribed(ctx, taskId, creator);

    if (session.sessionGroupId !== undefined) {
      await leaveSessionGroup(ctx.db, session);
    }
    await ctx.db.patch(session._id, {
      owner: { kind: "task", taskId },
      updatedAt: now,
    });

    // The primary repo's PRs belong to the task, as a task session's do.
    // A linked repo's PR stays on the session (`sessionRepoId`), as for any
    // multi-repo task.
    const prs = await listOwnerPullRequests(ctx.db, {
      kind: "session",
      sessionId: session._id,
    });
    for (const row of prs) {
      if (row.owner.kind === "session" && row.owner.sessionRepoId === undefined) {
        await ctx.db.patch(row._id, { owner: { kind: "task", taskId } });
      }
    }
    await syncOwnerPrSummary(ctx, { kind: "task", taskId });
    await syncOwnerPrSummary(ctx, { kind: "session", sessionId: session._id });
    await moveChatSourceRows(ctx, session._id, taskId);

    const task = await ctx.db.get(taskId);
    await requestCoordinatorWake(ctx, {
      projectId: project._id,
      reason: "ask",
      key: `session-added:${session._id}`,
      text: `A session was added to this project as task ${task?.taskNumber !== undefined ? `#${task.taskNumber} ` : ""}"${session.title}" (${taskId}). It keeps its own chat, branch and PR, and its work so far. Note it in your plan. Do not start or merge it unless someone asks; reply with one line on where it fits.`,
    });
    await onProjectTasksChanged(ctx, project._id);
    return {
      taskId,
      href: await ownedSessionHref(ctx.db, { kind: "task", taskId }),
    };
  },
});

/**
 * Where an owned session's work lives now: its task (a project task's tab, or
 * the quick task) or its project. Null for a standalone session.
 */
async function ownedSessionHref(
  db: DatabaseReader,
  owner: Doc<"sessions">["owner"],
): Promise<string | null> {
  if (owner.kind === "standalone") return null;
  if (owner.kind === "project") {
    const project = await db.get(owner.projectId);
    const repo = project ? await db.get(project.repoId) : null;
    return project && repo ? entityHref("project", repo, project.numId) : null;
  }
  const task = await db.get(owner.taskId);
  if (!task || task.repoId === undefined) return null;
  if (task.projectId === undefined) {
    const repo = await db.get(task.repoId);
    return repo ? entityHref("task", repo, task.numId) : null;
  }
  const project = await db.get(task.projectId);
  const repo = project ? await db.get(project.repoId) : null;
  if (!project || !repo) return null;
  const projectHref = entityHref("project", repo, project.numId);
  return task.numId === undefined
    ? projectHref
    : `${projectHref}?tasks=${task.numId}&task=${task.numId}`;
}

/**
 * An old `/sessions/N` link to a session that now belongs to a task or a
 * project opens its new page (`ownedSessionHref`). Null when it is standalone.
 */
export const ownerPageHref = authQuery({
  args: { sessionId: v.id("sessions") },
  returns: v.union(v.string(), v.null()),
  handler: async (ctx, args) => {
    const session = await ctx.db.get(args.sessionId);
    if (!session || !(await hasRepoAccess(ctx.db, session.repoId, ctx.userId))) {
      return null;
    }
    return await ownedSessionHref(ctx.db, session.owner);
  },
});
