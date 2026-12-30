import { hasActiveTaskRun } from "./_agentTasks/taskRunStatus";
import { patchTaskState, reconcileTaskCloseTimes } from "./_agentTasks/closeTimes";
import {
  customCtx,
  customMutation,
  customQuery,
  customAction,
} from "convex-helpers/server/customFunctions";
import type { GenericDatabaseReader } from "convex/server";
import { makeFunctionReference } from "convex/server";
import { ConvexError } from "convex/values";
import { archiveCopy } from "@eva/shared";
import {
  query,
  mutation,
  action,
  internalQuery,
  internalMutation,
  internalAction,
} from "./_generated/server";
import type { ActionCtx, MutationCtx, QueryCtx } from "./_generated/server";
import { api, internal } from "./_generated/api";
import { requireCurrentUserId, userAuth } from "./_auth/currentUser";
import { isSandboxIdentity } from "./_auth/sandboxIdentity";
import { readerFor, writerFor } from "./_auth/computerControl";
import { assertNotInMaintenance } from "./maintenance";
import type {
  DataModel,
  Doc,
  Id,
  TableNames,
} from "./_generated/dataModel";
import { isEntityArchived } from "./numId";
import { cancelTaskRunSchedule } from "./_agentTasks/runState";
import { readProjectWorkSessions } from "./_agentTasks/workSessions";
import {
  loadWorkSession,
  loadWorkSessions,
  type WorkSession,
} from "./_sessions/record";

export async function userCanAccessRepo(
  db: GenericDatabaseReader<DataModel>,
  repo: Doc<"githubRepos">,
  userId: Id<"users">,
): Promise<boolean> {
  if (repo.connectedBy === userId) return true;
  return repo.teamId !== undefined && hasTeamAccess(db, repo.teamId, userId);
}

export async function hasRepoAccess(
  db: GenericDatabaseReader<DataModel>,
  repoId: Id<"githubRepos">,
  userId: Id<"users">,
): Promise<boolean> {
  const repo = await db.get(repoId);
  return repo ? await userCanAccessRepo(db, repo, userId) : false;
}

/** The distinct ids in `repoIds` the user may access, in order. */
export async function accessibleRepoIds(
  db: GenericDatabaseReader<DataModel>,
  repoIds: ReadonlyArray<Id<"githubRepos">>,
  userId: Id<"users">,
): Promise<Id<"githubRepos">[]> {
  const unique = [...new Set(repoIds)];
  const allowed = await Promise.all(
    unique.map((repoId) => hasRepoAccess(db, repoId, userId)),
  );
  return unique.filter((_, i) => allowed[i]);
}

export async function getRepoWithAccess(
  db: GenericDatabaseReader<DataModel>,
  repoId: Id<"githubRepos">,
  userId: Id<"users">,
): Promise<Doc<"githubRepos">> {
  const repo = await db.get(repoId);
  if (!repo) throw new Error("Repository not found");
  if (!(await userCanAccessRepo(db, repo, userId))) {
    throw new Error("Not authorized");
  }
  return repo;
}

export async function getActionRepoWithAccess(
  ctx: Pick<ActionCtx, "runQuery">,
  repoId: Id<"githubRepos">,
): Promise<Doc<"githubRepos">> {
  const repo = await ctx.runQuery(api.githubRepos.getAccessibleForAction, {
    id: repoId,
  });
  if (!repo) throw new Error("Not authorized to access this repository");
  return repo;
}

export async function assertActionSandboxAccess(
  ctx: Pick<ActionCtx, "runQuery">,
  repoId: Id<"githubRepos">,
  sandboxId: string,
): Promise<void> {
  await getActionRepoWithAccess(ctx, repoId);
  if (!(await ctx.runQuery(internal.sandboxHeal.canReach, { repoId, sandboxId }))) {
    throw new Error("Not authorized to access this sandbox");
  }
}

/** Throws unless the caller may open the session. */
export async function assertActionSessionAccess(
  ctx: Pick<ActionCtx, "runQuery">,
  sessionId: Id<"sessions">,
): Promise<void> {
  if (!(await ctx.runQuery(api.sessions.canOpen, { id: sessionId }))) {
    throw new Error("Not authorized");
  }
}

export async function assertActionTeamAccess(
  ctx: Pick<ActionCtx, "runQuery">,
  teamId: Id<"teams">,
): Promise<void> {
  const team = await ctx.runQuery(api.teams.get, { id: String(teamId) });
  if (!team) throw new Error("Not authorized to access this team");
}

/** Fetches a user's membership row for a team, or null if they aren't a member. */
export function getTeamMembership(
  db: GenericDatabaseReader<DataModel>,
  teamId: Id<"teams">,
  userId: Id<"users">,
): Promise<Doc<"teamMembers"> | null> {
  return db
    .query("teamMembers")
    .withIndex("by_team_and_user", (q) =>
      q.eq("teamId", teamId).eq("userId", userId),
    )
    .first();
}

export async function requireAppAdmin(
  db: GenericDatabaseReader<DataModel>,
  userId: Id<"users">,
): Promise<void> {
  const user = await db.get(userId);
  if (user?.isAdmin !== true) {
    throw new Error("Only app admins can change app-wide settings");
  }
}

export async function hasTeamAccess(
  db: GenericDatabaseReader<DataModel>,
  teamId: Id<"teams">,
  userId: Id<"users">,
): Promise<boolean> {
  return (await getTeamMembership(db, teamId, userId)) !== null;
}

export async function requireTeamOwner(
  db: GenericDatabaseReader<DataModel>,
  teamId: Id<"teams">,
  userId: Id<"users">,
  errorMessage: string,
): Promise<void> {
  const membership = await getTeamMembership(db, teamId, userId);
  if (!membership || membership.role !== "owner") {
    throw new Error(errorMessage);
  }
}

type PrivacyFields = Pick<Doc<"sessions">, "computerId" | "aveThreadOf" | "userId">;

/**
 * A chat on a person's own computer, and their Manager Ave, are theirs alone:
 * teammates may not list, open or drive them.
 */
export function isPrivateSession(session: PrivacyFields): boolean {
  return session.computerId !== undefined || session.aveThreadOf !== undefined;
}

export function isPrivateToSomeoneElse(
  session: PrivacyFields,
  userId: Id<"users">,
): boolean {
  return isPrivateSession(session) && session.userId !== userId;
}

/** Whether the user may open a session: its repo, and its owner when it is private. */
export async function hasSessionAccess(
  db: GenericDatabaseReader<DataModel>,
  session: PrivacyFields & Pick<Doc<"sessions">, "repoId">,
  userId: Id<"users">,
  canAccessRepo = (repoId: Id<"githubRepos">) => hasRepoAccess(db, repoId, userId),
): Promise<boolean> {
  if (isPrivateToSomeoneElse(session, userId)) return false;
  return canAccessRepo(session.repoId);
}

/** `hasSessionAccess` from a chat. The chat's own user started its session, so only others need the session read. */
export async function hasSessionChatAccess(
  db: GenericDatabaseReader<DataModel>,
  chat: Pick<Doc<"sessionChats">, "sessionId" | "repoId" | "userId">,
  userId: Id<"users">,
  canAccessRepo = (repoId: Id<"githubRepos">) => hasRepoAccess(db, repoId, userId),
): Promise<boolean> {
  if (chat.userId === userId) return canAccessRepo(chat.repoId);
  const session = await db.get(chat.sessionId);
  return session !== null && (await hasSessionAccess(db, session, userId, canAccessRepo));
}

/** Whether the user may act in a chat, from any row that a message or question hangs on. */
export async function hasChatParentAccess(
  db: GenericDatabaseReader<DataModel>,
  parent: Doc<"sessionChats"> | Doc<"sessions"> | Doc<"projects">,
  userId: Id<"users">,
): Promise<boolean> {
  if ("sessionId" in parent) return hasSessionChatAccess(db, parent, userId);
  if (("computerId" in parent || "aveThreadOf" in parent) && isPrivateToSomeoneElse(parent, userId)) return false;
  return hasRepoAccess(db, parent.repoId, userId);
}

type VisibilityFields = PrivacyFields &
  Pick<Doc<"sessions">, "workStatus" | "createdBy">;

/** A Draft is private to its creator, and a private session to its owner; other work is shared. */
export function isTaskVisibleTo(
  session: VisibilityFields,
  userId: Id<"users">,
): boolean {
  if (isPrivateToSomeoneElse(session, userId)) return false;
  return session.workStatus !== "draft" || (session.createdBy ?? session.userId) === userId;
}

/** Checks if a user can open a work session: Draft privacy, then its repo. */
export async function hasTaskAccess(
  db: GenericDatabaseReader<DataModel>,
  session: VisibilityFields & Pick<Doc<"sessions">, "repoId">,
  userId: Id<"users">,
  canAccessRepo = (repoId: Id<"githubRepos">) => hasRepoAccess(db, repoId, userId),
): Promise<boolean> {
  if (!isTaskVisibleTo(session, userId)) return false;
  return canAccessRepo(session.repoId);
}

/**
 * A project's work sessions the user may know of (no one else's Drafts), each
 * with whether the user can open it (`hasTaskAccess`: a session in a repo they
 * cannot access is locked). With `deleted`, the sessions deleted on their own
 * instead. The caller checks access to the project.
 */
export async function listProjectTaskRows(
  db: GenericDatabaseReader<DataModel>,
  projectId: Id<"projects">,
  userId: Id<"users">,
  { deleted = false, sessionIds, canAccessRepo }: {
    deleted?: boolean | "all";
    sessionIds?: readonly Id<"sessions">[];
    canAccessRepo?: ScopedListCtx["canAccessRepo"];
  } = {},
): Promise<Array<{ session: WorkSession; canAccess: boolean }>> {
  const candidates = sessionIds
    ? await loadWorkSessions(db, [...new Set(sessionIds)])
    : await readProjectWorkSessions(db, projectId, deleted);
  const sessions = candidates.filter(
    (session) =>
      session.projectId === projectId &&
      (deleted === "all" || (session.deletedAt !== undefined) === deleted) &&
      isTaskVisibleTo(session, userId),
  );
  const access = new Map<Id<"githubRepos">, Promise<boolean>>();
  return Promise.all(sessions.map(async (session) => {
    let allowed = access.get(session.repoId);
    if (!allowed) {
      allowed = canAccessRepo?.(session.repoId) ?? hasRepoAccess(db, session.repoId, userId);
      access.set(session.repoId, allowed);
    }
    return { session, canAccess: await allowed };
  }));
}

/** `listProjectTaskRows` without the locked rows: the project sessions the user can open. */
export async function listProjectTasksForUser(
  db: GenericDatabaseReader<DataModel>,
  projectId: Id<"projects">,
  userId: Id<"users">,
  deleted: boolean | "all" = false,
): Promise<WorkSession[]> {
  const rows = await listProjectTaskRows(db, projectId, userId, { deleted });
  return rows.flatMap((row) => (row.canAccess ? [row.session] : []));
}

export async function getTaskWithAccess(
  db: GenericDatabaseReader<DataModel>,
  sessionId: Id<"sessions">,
  userId: Id<"users">,
): Promise<WorkSession> {
  const session = await loadWorkSession(db, sessionId);
  if (!session) throw new Error("Session not found");
  if (!(await hasTaskAccess(db, session, userId))) {
    throw new Error("Not authorized");
  }
  return session;
}

export async function getSessionWithAccess(
  db: GenericDatabaseReader<DataModel>,
  sessionId: Id<"sessions">,
  userId: Id<"users">,
): Promise<Doc<"sessions">> {
  const session = await db.get(sessionId);
  if (!session) throw new Error("Session not found");
  if (!(await hasSessionAccess(db, session, userId))) {
    throw new Error("Not authorized");
  }
  return session;
}

/** A person's chat reads can use the owner on the chat. Sandbox reads
 * still load the session through its row-level access rules. */
export async function assertMessageReadAccess(
  ctx: ScopedListCtx,
  parentId: Id<"sessionChats"> | Id<"sessions"> | Id<"projects">,
): Promise<Doc<"sessionChats"> | undefined> {
  const chatId = ctx.db.normalizeId("sessionChats", parentId);
  if (!chatId || !ctx.person) {
    await assertMessageParentAccess(ctx.db, parentId, ctx.userId);
    return;
  }
  const chat = await ctx.db.get(chatId);
  if (!chat) throw new Error("Chat not found");
  if (!(await hasSessionChatAccess(ctx.db, chat, ctx.userId, ctx.canAccessRepo))) {
    throw new Error("Not authorized");
  }
  return chat;
}

export async function assertMessageParentAccess(
  db: GenericDatabaseReader<DataModel>,
  parentId:
    | Id<"sessionChats">
    | Id<"sessions">
    | Id<"projects">,
  userId: Id<"users">,
): Promise<void> {
  const rawId = String(parentId);
  const chatId = db.normalizeId("sessionChats", rawId);
  if (chatId) {
    const chat = await db.get(chatId);
    if (!chat) throw new Error("Chat not found");
    await getSessionWithAccess(db, chat.sessionId, userId);
    return;
  }

  const sessionId = db.normalizeId("sessions", rawId);
  if (sessionId) {
    await getSessionWithAccess(db, sessionId, userId);
    return;
  }

  const projectId = db.normalizeId("projects", rawId);
  if (projectId) {
    await getProjectWithAccess(db, projectId, userId);
    return;
  }

  throw new Error("Not authorized");
}

/**
 * The hook every child task status change, run end and child PR merge calls:
 * it schedules the project's next ready tasks (`scheduleReadyTasks`).
 * Scheduled, as this module stays a leaf; idempotent, so a call with nothing
 * new starts nothing. A project's stage comes from its tasks and its Done
 * mark (`projectStage`).
 */
export async function onProjectTasksChanged(
  ctx: MutationCtx,
  projectId: Id<"projects">,
): Promise<void> {
  await ctx.scheduler.runAfter(0, internal.buildWorkflow.scheduleReadyTasks, {
    projectId,
  });
}

/**
 * Refuses an edit to an archived project: it is read-only until unarchived.
 * Every mutation that edits a project (or approves its tasks) calls this.
 */
export function assertProjectNotArchived(project: { archivedAt?: number }): void {
  if (isEntityArchived(project)) {
    throw new ConvexError(archiveCopy("project").readOnly);
  }
}

/**
 * Why a work session is read-only: it is deleted, or its project is archived
 * (a project archives as one unit). Undefined when it can be edited.
 */
export async function taskReadOnlyReason(
  db: GenericDatabaseReader<DataModel>,
  session: Pick<Doc<"sessions">, "deletedAt" | "projectId">,
): Promise<string | undefined> {
  if (session.deletedAt !== undefined) return archiveCopy("task").readOnly;
  const project = session.projectId ? await db.get(session.projectId) : null;
  return project && isEntityArchived(project) ? archiveCopy("project").readOnly : undefined;
}

/** Refuses an edit to a read-only work session. Every mutation that edits work calls this. */
export async function assertTaskNotArchived(
  db: GenericDatabaseReader<DataModel>,
  session: Pick<Doc<"sessions">, "deletedAt" | "projectId">,
): Promise<void> {
  const reason = await taskReadOnlyReason(db, session);
  if (reason !== undefined) throw new ConvexError(reason);
}

export async function getProjectWithAccess(
  db: GenericDatabaseReader<DataModel>,
  projectId: Id<"projects">,
  userId: Id<"users">,
): Promise<Doc<"projects">> {
  const project = await db.get(projectId);
  if (!project) throw new Error("Project not found");
  if (!(await hasRepoAccess(db, project.repoId, userId))) {
    throw new Error("Not authorized");
  }
  return project;
}

/**
 * A run of the work is scheduled, going or queued: its schedule is set
 * (`sessions.run`) or a task-mode turn is open or queued in its chat.
 */
export async function taskRunPending(
  db: GenericDatabaseReader<DataModel>,
  session: WorkSession,
): Promise<boolean> {
  return session.run !== undefined || (await hasActiveTaskRun(db, session));
}

/**
 * Deletes a piece of work (soft, `deletedAt`): cancels its scheduled run and
 * hides it from lists. The row and its chat stay; `restoreWork` brings it
 * back. The caller stops its sandbox.
 */
export async function archiveAgentTask(
  ctx: MutationCtx,
  sessionId: Id<"sessions">,
): Promise<void> {
  const session = await loadWorkSession(ctx.db, sessionId);
  if (!session || session.deletedAt !== undefined) return;
  await cancelTaskRunSchedule(ctx, sessionId);
  await patchTaskState(ctx, sessionId, { deletedAt: Date.now() });
  await reconcileTaskCloseTimes(ctx, sessionId);
}

const getUserIdFromIdentityRef = makeFunctionReference<
  "query",
  Record<string, never>,
  Id<"users"> | null
>("auth:getUserIdFromIdentity");

async function resolveActionUserId(ctx: ActionCtx): Promise<Id<"users">> {
  const userId = await ctx.runQuery(getUserIdFromIdentityRef);
  if (!userId) {
    throw new Error("Not authenticated");
  }
  return userId;
}

const queryCaller = async (ctx: QueryCtx) => {
  const viewer = await userAuth.requireCurrentUser(ctx);
  return { db: await readerFor(ctx), userId: viewer._id, viewer };
};
const mutationCaller = async (ctx: MutationCtx) => ({
  db: await writerFor(ctx),
  userId: await requireCurrentUserId(ctx),
});
const actionCaller = async (ctx: ActionCtx) => ({ userId: await resolveActionUserId(ctx) });

/**
 * Authenticated function wrappers — inject `userId` into the handler context,
 * throw if not authenticated, and throw while maintenance mode is on (see
 * `maintenance.ts`). `db` holds only what the caller may know of (`readerFor`).
 * Actions resolve the userId through a query roundtrip.
 */
export const authQuery = customQuery(query, customCtx(async (ctx) => {
  assertNotInMaintenance();
  return await queryCaller(ctx);
}));
/** See `authQuery`. */
export const authMutation = customMutation(mutation, customCtx(async (ctx) => {
  assertNotInMaintenance();
  return await mutationCaller(ctx);
}));
/** See `authQuery`. */
export const authAction = customAction(action, customCtx(async (ctx) => {
  assertNotInMaintenance();
  return await actionCaller(ctx);
}));

/** A missing scope always falls back to the current user record, including during a Clerk rebind. */
export async function scopedCaller(ctx: QueryCtx) {
  assertNotInMaintenance();
  const identity = await ctx.auth.getUserIdentity();
  const scope = identity?.subject
    ? await ctx.db.query("inboxScopes").withIndex("by_clerk", q => q.eq("clerkId", identity.subject)).unique()
    : null;
  const userId = scope?.userId ?? await requireCurrentUserId(ctx);
  return { userId, scope, person: !isSandboxIdentity(identity) };
}

export const scopedMutation = customMutation(mutation, customCtx(async (ctx) => {
  const { userId } = await scopedCaller(ctx);
  return { db: await writerFor(ctx), userId };
}));

async function listCaller(ctx: QueryCtx) {
  const { userId, scope, person } = await scopedCaller(ctx);
  const db = await readerFor(ctx);
  const canAccessRepo = async (repoId: Id<"githubRepos">) =>
    (person && scope?.repoIds.includes(repoId)) || hasRepoAccess(db, repoId, userId);
  return { db, userId, scope, person, canAccessRepo };
}

export type ScopedListCtx = QueryCtx & Awaited<ReturnType<typeof listCaller>>;

/** Clerk rebindings and permission changes remove the scope synchronously. Missing scopes use live authorization. */
export const scopedListQuery = customQuery(query, customCtx(listCaller));

/**
 * Internal authenticated wrappers — same as the public ones but on the
 * internal builders and with no maintenance gate, so they run during
 * maintenance.
 */
export const internalAuthQuery = customQuery(internalQuery, customCtx(queryCaller));
/** See `internalAuthQuery`. */
export const internalAuthMutation = customMutation(internalMutation, customCtx(mutationCaller));
/** See `internalAuthQuery`. */
export const internalAuthAction = customAction(internalAction, customCtx(actionCaller));

/**
 * A string id from outside Convex's validators (an MCP tool's argument),
 * checked against its table. Throws `${what} not found` when it is not one.
 */
export function normalizeIdOrThrow<Table extends TableNames>(
  db: GenericDatabaseReader<DataModel>,
  table: Table,
  id: string,
  what: string,
): Id<Table> {
  const normalized = db.normalizeId(table, id);
  if (normalized === null) throw new Error(`${what} not found`);
  return normalized;
}
