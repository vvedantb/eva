import { v, type Infer } from "convex/values";
import type { FilterBuilder, NamedTableInfo } from "convex/server";
import type { DataModel, Doc, Id } from "../_generated/dataModel";
import type { DatabaseReader } from "../_generated/server";
import { COORDINATOR_VCPUS } from "../_sandbox/provider";
// Leaf import: the @eva/shared barrel reaches back into the schema validators,
// which import this module.
import { DESKTOP_PORT, EDITOR_PORT } from "@eva/shared/sandboxPorts";

/**
 * Who a session belongs to. One field, `sessions.owner`, holds it:
 *
 *   standalone   a session the user opened; listed in the sessions sidebar.
 *                Its `taskId` is its task record (status, priority, labels),
 *                so it shows on the Board; it keeps the session page
 *   task         the hidden session behind one project task (`agentTasks`);
 *                a quick task is a standalone session's record
 *   project      the hidden session of a project's coordinator chat
 *   projectPreview  the hidden session that runs a project's branch as its
 *                shared preview (`_projects/preview.ts`). It runs no agent.
 *
 * The id lives inside its kind, so "task session without a task" cannot be
 * written. The owner is set at insert. Moving work in or out of a project
 * changes it: "Add to project" (`_sessions/addToProject.ts`) turns a
 * standalone session into a project task's session, and a task moved out of
 * its project turns back (`_sessions/leaveProject.ts`). Readers compute from
 * the current owner, never from a copy taken at insert.
 */
export const sessionOwnerValidator = v.union(
  v.object({
    kind: v.literal("standalone"),
    taskId: v.id("agentTasks"),
  }),
  v.object({ kind: v.literal("task"), taskId: v.id("agentTasks") }),
  v.object({ kind: v.literal("project"), projectId: v.id("projects") }),
  v.object({
    kind: v.literal("projectPreview"),
    projectId: v.id("projects"),
  }),
);

export type SessionOwner = Infer<typeof sessionOwnerValidator>;

/** A task or project owner, as an argument (`sessions.getOwnedWithSeed` / `ensureOwned`). */
export const ownedSessionOwnerValidator = v.union(
  v.object({ kind: v.literal("task"), taskId: v.id("agentTasks") }),
  v.object({ kind: v.literal("project"), projectId: v.id("projects") }),
);
/** A task or project owner: the kinds that own one work session each. */
export type OwnedSessionOwner = Extract<
  SessionOwner,
  { kind: "task" } | { kind: "project" }
>;

type OwnerFields = Pick<Doc<"sessions">, "owner">;

/**
 * The task record of a session: a standalone session's own, or the task that
 * owns it. Undefined for a project's session.
 */
export function sessionRecordTaskId(
  session: OwnerFields,
): Id<"agentTasks"> | undefined {
  const owner = sessionOwner(session);
  return owner.kind === "standalone" || owner.kind === "task"
    ? owner.taskId
    : undefined;
}

/**
 * The task record behind a session: a standalone session's own (a quick
 * task), or the project task that owns it. Null for a project's session or
 * a record that is gone.
 */
export async function loadSessionTask(
  db: DatabaseReader,
  session: OwnerFields,
): Promise<Doc<"agentTasks"> | null> {
  const taskId = sessionRecordTaskId(session);
  return taskId === undefined ? null : await db.get(taskId);
}

export function sessionOwner(session: OwnerFields): SessionOwner {
  return session.owner;
}

export function isStandaloneSession(session: OwnerFields): boolean {
  return sessionOwner(session).kind === "standalone";
}

/**
 * Query filter for the user-facing session surfaces (mentions, search,
 * analytics): a task's or project's session is reached through its owner.
 * The Sessions list itself reads `by_repo_owner_deleted_and_archived_at`.
 */
export function standaloneOnly(
  q: FilterBuilder<NamedTableInfo<DataModel, "sessions">>,
) {
  return q.eq(q.field("owner.kind"), "standalone");
}

type WorkTask = Pick<Doc<"agentTasks">, "_id">;

/** Anything that works on an owned session: a task, or a loaded owner. */
export type WorkTarget = WorkTask | OwnerEntity;

/**
 * The one rule for which session something works on (runs, chat, sandbox):
 * every task owns its own session, also when it belongs to a project; a
 * project owns its coordinator session.
 */
export function workSessionOwner(target: WorkTarget): OwnedSessionOwner {
  if (!("kind" in target)) return { kind: "task", taskId: target._id };
  return target.kind === "task"
    ? { kind: "task", taskId: target.task._id }
    : { kind: "project", projectId: target.project._id };
}

/**
 * The session a task or owner works on (`workSessionOwner`), or null before
 * anything needed it (the owner then still keeps its sandbox fields on its
 * own row). Every reader of a task's session asks here; a bare project id
 * reads `findOwnedSession` directly.
 */
export async function findWorkSession(
  db: DatabaseReader,
  target: WorkTarget,
): Promise<Doc<"sessions"> | null> {
  return await findOwnedSession(db, workSessionOwner(target));
}

/**
 * The session that holds the sandbox of a session, task or project named by
 * a bare id (an MCP token's entity): the session itself, a task's own, or a
 * project's. Null for a malformed id or before the session exists.
 */
export async function findEntitySession(
  db: DatabaseReader,
  kind: "session" | "task" | "project",
  id: string,
): Promise<Doc<"sessions"> | null> {
  if (kind === "session") {
    const sessionId = db.normalizeId("sessions", id);
    return sessionId ? await db.get(sessionId) : null;
  }
  if (kind === "task") {
    const taskId = db.normalizeId("agentTasks", id);
    const task = taskId ? await db.get(taskId) : null;
    return task ? await findWorkSession(db, task) : null;
  }
  const projectId = db.normalizeId("projects", id);
  return projectId
    ? await findOwnedSession(db, { kind: "project", projectId })
    : null;
}

/**
 * The one rule for a read-only sandbox: a project coordinator's (plan
 * decision 6) and a project preview's, which only pulls its branch. Every GitHub token such a sandbox gets is read-only
 * (`mintSandboxGitToken`): the env token at create, the clone, the runner's
 * refresh (its VM token carries `EVA_READ_ONLY_GIT_CLAIM`) and the credential
 * helper (`sandboxGitCredentials.resolveCredentialRequest`).
 */
export function isReadOnlySandboxOwner(owner: SessionOwner): boolean {
  return owner.kind === "project" || owner.kind === "projectPreview";
}

/** How a session's sandbox boots, by its owner. */
export interface SessionSandboxProfile {
  vcpus: number | undefined;
  runsServices: boolean;
  /** Published ports; undefined is the provider default. */
  ports: readonly number[] | undefined;
}

/**
 * A project coordinator only reads code (plan decision 22): a small sandbox
 * (`COORDINATOR_VCPUS`), no dependency install, and no dev server,
 * background or startup commands, so it has no Preview. It publishes only the
 * editor and desktop ports: a server started by hand stays unreachable, so
 * nobody can enter data in it by mistake. Every other owner,
 * a project preview included, gets the app's size and its services.
 * Unknown owner: the default.
 */
export function sessionSandboxProfile(
  owner: SessionOwner | undefined,
): SessionSandboxProfile {
  return owner?.kind === "project"
    ? {
        vcpus: COORDINATOR_VCPUS,
        runsServices: false,
        ports: [EDITOR_PORT, DESKTOP_PORT],
      }
    : { vcpus: undefined, runsServices: true, ports: undefined };
}

/** The task a session belongs to, or undefined for any other owner. */
export function sessionOwnerTaskId(
  session: OwnerFields,
): Id<"agentTasks"> | undefined {
  const owner = sessionOwner(session);
  return owner.kind === "task" ? owner.taskId : undefined;
}

/** The project a session belongs to, or undefined for any other owner. */
export function sessionOwnerProjectId(
  session: OwnerFields,
): Id<"projects"> | undefined {
  const owner = sessionOwner(session);
  return owner.kind === "project" ? owner.projectId : undefined;
}

/**
 * The task or project a session's work shows under on lists (Board cards,
 * task rows): its task record, a standalone session's included, else its
 * project.
 */
export function sessionWorkEntityId(
  session: OwnerFields,
): Id<"agentTasks"> | Id<"projects"> | undefined {
  return sessionRecordTaskId(session) ?? sessionOwnerProjectId(session);
}

/**
 * The task or project that owns the session, or undefined for a standalone
 * one. Attribution (docs, unread, mentions, watches) routes through it.
 */
export function sessionOwnerEntityId(
  session: OwnerFields,
): Id<"agentTasks"> | Id<"projects"> | undefined {
  return sessionOwnerTaskId(session) ?? sessionOwnerProjectId(session);
}

/**
 * Guard for the session-only actions an owned session refuses: fork, add to a
 * group, open another chat, rename. A task's or project's session mirrors its
 * owner; those actions belong to the owner, or to standalone sessions.
 */
export function assertStandaloneSession(
  session: OwnerFields,
  action: string,
): void {
  const owner = sessionOwner(session);
  if (owner.kind !== "standalone") {
    throw new Error(`A ${owner.kind}'s session cannot ${action}.`);
  }
}

/**
 * The one session a task or project owns, or null when it has none yet. A
 * raw lookup by owner: what a task or project works on is `findWorkSession`.
 * Throws when two sessions claim the same owner: that is a bug upstream.
 */
export async function findOwnedSession(
  db: DatabaseReader,
  owner: OwnedSessionOwner,
): Promise<Doc<"sessions"> | null> {
  switch (owner.kind) {
    case "task":
      return await db
        .query("sessions")
            .withIndex("by_owner_task", (q) =>
          q.eq("owner.taskId", owner.taskId).eq("deletedAt", undefined),
        )
        .unique();
    case "project":
      return await db
        .query("sessions")
        .withIndex("by_owner_kind_and_project", (q) =>
          q.eq("owner.kind", "project").eq("owner.projectId", owner.projectId),
        )
        .unique();
  }
}

/** The project's preview session (`_projects/preview.ts`), or null before its first start. */
export async function findProjectPreviewSession(
  db: DatabaseReader,
  projectId: Id<"projects">,
): Promise<Doc<"sessions"> | null> {
  return await db
    .query("sessions")
    .withIndex("by_owner_kind_and_project", (q) =>
      q.eq("owner.kind", "projectPreview").eq("owner.projectId", projectId),
    )
    .unique();
}

/** The loaded task or project an owned session belongs to. */
export type OwnerEntity =
  | { kind: "task"; task: Doc<"agentTasks"> }
  | { kind: "project"; project: Doc<"projects"> };

/** A session and one of its chats. */
export type OwnerChat = {
  session: Doc<"sessions">;
  chat: Doc<"sessionChats">;
};

