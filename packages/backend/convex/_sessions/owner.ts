import { v } from "convex/values";
import type { Doc, Id } from "../_generated/dataModel";
import type { DatabaseReader } from "../_generated/server";
import { COORDINATOR_VCPUS } from "../_sandbox/provider";
import { DESKTOP_PORT, EDITOR_PORT } from "@eva/shared/sandboxPorts";
import {
  coordinatorProjectId,
  isProjectSession,
  sessionIdOfTask,
  type WorkSession,
} from "./record";

/**
 * What a session is: standalone work, a project session ("task"), a project
 * coordinator, a project preview or Manager Ave. Derived from the row by
 * `sessionOwner`.
 */
export type SessionOwner =
  | { kind: "standalone" }
  | { kind: "task" }
  | { kind: "project"; projectId: Id<"projects"> }
  | { kind: "projectPreview"; projectId: Id<"projects"> }
  | { kind: "ave"; threadId: Id<"aveThreads"> };

/** A session a surface opens by what it belongs to: a piece of work, or a project's coordinator. */
export const ownedSessionOwnerValidator = v.union(
  v.object({ kind: v.literal("work"), sessionId: v.id("sessions") }),
  v.object({ kind: v.literal("project"), projectId: v.id("projects") }),
);
/** See `ownedSessionOwnerValidator`. */
export type OwnedSessionOwner = typeof ownedSessionOwnerValidator.type;

type RoleFields = Pick<Doc<"sessions">, "owner" | "workStatus" | "projectId" | "coordinatorOf">;

/** What a session is (see `SessionOwner`). */
export function sessionOwner(session: RoleFields): SessionOwner {
  const projectId = coordinatorProjectId(session);
  if (projectId !== undefined) return { kind: "project", projectId };
  const owner = session.owner;
  if (owner?.kind === "projectPreview" || owner?.kind === "ave") return owner;
  return isProjectSession(session) ? { kind: "task" } : { kind: "standalone" };
}

/** True for work outside any project: the Sessions list and Board rows. */
export function isStandaloneSession(session: RoleFields): boolean {
  return sessionOwner(session).kind === "standalone";
}

/** The session a chat or link names by kind; a task id is an old id from outside.
 * Old shape until tasksIntoSessions runs: a task id resolves to its session.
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
    const sessionId = taskId ? await sessionIdOfTask(db, taskId) : undefined;
    return sessionId ? await db.get(sessionId) : null;
  }
  const projectId = db.normalizeId("projects", id);
  return projectId ? await findCoordinatorSession(db, projectId) : null;
}

/**
 * The one rule for a read-only sandbox: a project coordinator's (plan
 * decision 6) and a project preview's, which only pulls its branch. Every GitHub token such a sandbox gets is read-only
 * (`mintSandboxGitToken`): the env token at create, the clone, the runner's
 * refresh (its VM token carries `EVA_READ_ONLY_GIT_CLAIM`) and the credential
 * helper (`sandboxGitCredentials.resolveCredentialRequest`).
 */
export function isReadOnlySandboxOwner(owner: SessionOwner): boolean {
  return (
    owner.kind === "project" ||
    owner.kind === "projectPreview" ||
    owner.kind === "ave"
  );
}

/** How a session's sandbox boots, by its owner. */
export interface SessionSandboxProfile {
  vcpus: number | undefined;
  runsServices: boolean;
  ports: readonly number[] | undefined;
  holdsRepo: boolean;
}

/**
 * A project coordinator only reads code (plan decision 22), and Manager Ave
 * only orchestrates: a small sandbox
 * (`COORDINATOR_VCPUS`), no dependency install, and no dev server,
 * background or startup commands, so it has no Preview. It publishes only the
 * editor and desktop ports: a server started by hand stays unreachable, so
 * nobody can enter data in it by mistake. Every other owner,
 * a project preview included, gets the app's size and its services.
 * Manager Ave's sandbox holds nothing of the Ave repo: no clone, GitHub token,
 * env vars or snapshot, only an empty local git workspace. Its users need no
 * access to that repo. Unknown owner: the default.
 */
export function sessionSandboxProfile(
  owner: SessionOwner | undefined,
): SessionSandboxProfile {
  return owner?.kind === "project" || owner?.kind === "ave"
    ? {
        vcpus: COORDINATOR_VCPUS,
        runsServices: false,
        ports: [EDITOR_PORT, DESKTOP_PORT],
        holdsRepo: owner.kind !== "ave",
      }
    : { vcpus: undefined, runsServices: true, ports: undefined, holdsRepo: true };
}

/**
 * Who may run a session's sandbox and its MCP tools: anyone with access to
 * its repo, and a user in their own Manager Ave session.
 */
export function canUseSessionSandbox(
  session: Pick<Doc<"sessions">, "owner" | "userId">,
  userId: Id<"users">,
  repoAccess: () => Promise<boolean>,
): Promise<boolean> {
  if (session.owner?.kind === "ave" && session.userId === userId) {
    return Promise.resolve(true);
  }
  return repoAccess();
}

/** Throws unless the session is standalone work. */
export function assertStandaloneSession(
  session: RoleFields,
  action: string,
): void {
  const owner = sessionOwner(session);
  if (owner.kind !== "standalone") {
    throw new Error(`A ${owner.kind}'s session cannot ${action}.`);
  }
}

/**
 * A project's coordinator chat session. Old shape until tasksIntoSessions
 * runs: a coordinator row still marked `owner.kind === "project"`.
 */
export async function findCoordinatorSession(
  db: DatabaseReader,
  projectId: Id<"projects">,
): Promise<Doc<"sessions"> | null> {
  const marked = await db
    .query("sessions")
    .withIndex("by_coordinator_of", (q) => q.eq("coordinatorOf", projectId))
    .first();
  if (marked) return marked;
  return await db
    .query("sessions")
    .withIndex("by_owner_kind_and_project", (q) =>
      q.eq("owner.kind", "project").eq("owner.projectId", projectId),
    )
    .first();
}

/** The session an owned-session target names: the work itself, or the project's coordinator. */
export async function findOwnedSession(
  db: DatabaseReader,
  owner: OwnedSessionOwner,
): Promise<Doc<"sessions"> | null> {
  if (owner.kind === "project") return await findCoordinatorSession(db, owner.projectId);
  const session = await db.get(owner.sessionId);
  return session && session.deletedAt === undefined ? session : null;
}

/** A project's preview session (it keeps `owner.kind === "projectPreview"`). */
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

/** What a chat surface belongs to: a piece of work, or a project (its coordinator). */
export type OwnerEntity =
  | { kind: "work"; session: WorkSession }
  | { kind: "project"; project: Doc<"projects"> };

/** A session and its main chat. */
export type OwnerChat = {
  session: Doc<"sessions">;
  chat: Doc<"sessionChats">;
};
