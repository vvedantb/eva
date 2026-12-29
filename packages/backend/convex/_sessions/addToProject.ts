import { reopenProject } from "../_projects/completion";
import { v } from "convex/values";
import type { Doc, Id } from "../_generated/dataModel";
import type { DatabaseReader, MutationCtx } from "../_generated/server";
import { entityHref, projectEvaHref, projectTaskHref } from "@eva/shared";
import {
  authMutation,
  authQuery,
  getProjectWithAccess,
  getSessionWithAccess,
  onProjectTasksChanged,
  hasSessionAccess,
} from "../functions";
import { isEntityArchived, isEntityDeleted } from "../numId";
import { buildSessionBranchName } from "../_git/branchNames";
import { patchTaskState, reconcileTaskCloseTimes } from "../_agentTasks/closeTimes";
import { findMainChat } from "../_sessionChats/helpers";
import { findOpenTurn } from "../_chat/turnStore";
import { requestCoordinatorWake } from "../_projects/coordinatorWake";
import { assertStandaloneSession, sessionOwner } from "./owner";
import { asWorkSession } from "./record";
import type { TaskStatus } from "@eva/shared/taskMeta";
import { isTaskEvent } from "../_messages/taskEvents";
import { retagTaskLogs } from "../_logs/resolveProjectId";

const DESCRIPTION_LIMIT = 4000;

/** The status a session gets when it joins a project, from its PR. */
export function addedTaskStatus(
  prState: Doc<"sessions">["prState"],
): TaskStatus {
  return prState === "merged" ? "done" : "in_progress";
}

async function firstPersonMessage(
  ctx: MutationCtx,
  chatId: Id<"sessionChats">,
): Promise<string | undefined> {
  let first: Doc<"messages"> | null = null;
  for await (const row of ctx.db
    .query("messages")
    .withIndex("by_parent_and_role", (q) =>
      q.eq("parentId", chatId).eq("role", "user"),
    )) {
    if (isTaskEvent(row)) continue;
    first = row;
    break;
  }
  const text = first?.content?.trim();
  if (!text) return undefined;
  return text.length > DESCRIPTION_LIMIT
    ? `${text.slice(0, DESCRIPTION_LIMIT - 1).trimEnd()}…`
    : text;
}

export function assertMayJoinProject({ computerId }: Pick<Doc<"sessions">, "computerId">): void {
  if (computerId !== undefined) {
    throw new Error("A chat on your computer is private to you, so it cannot join a project.");
  }
}

export async function assertSessionMovable(
  ctx: MutationCtx,
  session: Doc<"sessions">,
  userId: Id<"users">,
): Promise<void> {
  assertStandaloneSession(session, "be added to a project");
  const creator = session.createdBy ?? session.userId;
  const user = await ctx.db.get(userId);
  if (creator !== userId && user?.isAdmin !== true) {
    throw new Error("Only the session's creator can add it to a project.");
  }
  assertMayJoinProject(session);
  if (isEntityDeleted(session) || session.archive !== undefined) {
    throw new Error("Unarchive the session first.");
  }
}

export async function sessionHasOpenTurn(
  ctx: MutationCtx,
  sessionId: Id<"sessions">,
): Promise<boolean> {
  const chat = await findMainChat(ctx.db, sessionId);
  const [chatTurn, sessionTurn] = await Promise.all([
    chat ? findOpenTurn(ctx, chat._id) : null,
    findOpenTurn(ctx, sessionId),
  ]);
  return chatTurn !== null || sessionTurn !== null;
}

/**
 * Adds a standalone session to a project: it keeps its chat, branch, PRs and
 * work so far; its status follows its PR, and the coordinator is told.
 */
export async function moveSessionIntoProject(
  ctx: MutationCtx,
  params: {
    session: Doc<"sessions">;
    project: Doc<"projects">;
  },
): Promise<Id<"sessions">> {
  const { session, project } = params;
  assertMayJoinProject(session);
  const chat = await findMainChat(ctx.db, session._id);
  const description = chat ? await firstPersonMessage(ctx, chat._id) : undefined;
  const now = Date.now();
  await patchTaskState(ctx, session._id, {
    projectId: project._id,
    inboxProjectRepoId: session.coordinatorRetries !== undefined ? project.repoId : undefined,
    workStatus: addedTaskStatus(session.prState),
    description: description ?? session.title,
    baseBranch: session.baseBranch ?? project.baseBranch,
    branchName: session.branchName ?? buildSessionBranchName(session._id),
    approvedAt: now,
    origin: undefined,
    personal: undefined,
    updatedAt: now,
    ...(session.groupingProjectId !== undefined
      ? { groupingProjectId: undefined }
      : {}),
  });
  await reconcileTaskCloseTimes(ctx, session._id);
  await reopenProject(ctx, project._id);
  await retagTaskLogs(ctx.db, session, project._id);
  await requestCoordinatorWake(ctx, {
    projectId: project._id,
    reason: "ask",
    key: `session-added:${session._id}`,
    text: `A session was added to this project as task ${session.numId !== undefined ? `#${session.numId} ` : ""}"${session.title}" (${session._id}). It keeps its own chat, branch and PR, and its work so far. Note it in your plan. Do not start or merge it unless someone asks; reply with one line on where it fits.`,
  });
  await onProjectTasksChanged(ctx, project._id);
  return session._id;
}

export const addToProject = authMutation({
  args: {
    sessionId: v.id("sessions"),
    projectId: v.id("projects"),
  },
  returns: v.object({
    sessionId: v.id("sessions"),
    href: v.union(v.string(), v.null()),
  }),
  handler: async (ctx, args) => {
    const [session, project] = await Promise.all([
      getSessionWithAccess(ctx.db, args.sessionId, ctx.userId),
      getProjectWithAccess(ctx.db, args.projectId, ctx.userId),
    ]);
    await assertSessionMovable(ctx, session, ctx.userId);
    if (isEntityArchived(project)) {
      throw new Error("That project is archived.");
    }
    if (await sessionHasOpenTurn(ctx, session._id)) {
      throw new Error("Stop the running reply first, then add the session.");
    }
    const sessionId = await moveSessionIntoProject(ctx, { session, project });
    const moved = await ctx.db.get(sessionId);
    return {
      sessionId,
      href: moved ? await ownedSessionHref(ctx.db, moved) : null,
    };
  },
});

/** The page of a project (its Eva tab), or null. */
export async function projectPageHref(
  db: DatabaseReader,
  projectId: Id<"projects">,
): Promise<string | null> {
  const project = await db.get(projectId);
  const repo = project ? await db.get(project.repoId) : null;
  return project && repo ? entityHref("project", repo, project.numId) : null;
}

/**
 * The page a session lives on when it is not a standalone session: a
 * project session's task page, or its project's page. Null for standalone
 * and Manager Ave sessions.
 */
export async function ownedSessionHref(
  db: DatabaseReader,
  session: Doc<"sessions">,
): Promise<string | null> {
  const owner = sessionOwner(session);
  if (owner.kind === "standalone" || owner.kind === "ave") return null;
  if (owner.kind === "project" || owner.kind === "projectPreview") {
    return await projectPageHref(db, owner.projectId);
  }
  const work = asWorkSession(session);
  if (work?.projectId === undefined) return null;
  const project = await db.get(work.projectId);
  const repo = project ? await db.get(project.repoId) : null;
  if (!project || !repo) return null;
  if (project.numId === undefined) return entityHref("project", repo, undefined);
  return session.numId === undefined
    ? projectEvaHref(repo, project.numId)
    : projectTaskHref(repo, project.numId, session.numId);
}

/**
 * An old `/sessions/N` link to a session that now belongs to a project
 * opens its new page (`ownedSessionHref`). Null when it is standalone.
 */
export const ownerPageHref = authQuery({
  args: { sessionId: v.id("sessions") },
  returns: v.union(v.string(), v.null()),
  handler: async (ctx, args) => {
    const session = await ctx.db.get(args.sessionId);
    if (!session || !(await hasSessionAccess(ctx.db, session, ctx.userId))) {
      return null;
    }
    return await ownedSessionHref(ctx.db, session);
  },
});
