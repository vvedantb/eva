import { v } from "convex/values";
import type { Doc, Id } from "../_generated/dataModel";
import type { DatabaseReader } from "../_generated/server";
import { COORDINATOR_VCPUS } from "../_sandbox/provider";
import { DESKTOP_PORT, EDITOR_PORT } from "@eva/shared/sandboxPorts";
import { isProjectSession, type WorkSession } from "./record";

/**
 * What a session is: standalone work, a chat that works on its person's computer
 * itself, a project session ("task"), a project coordinator, a project preview or
 * Manager Ave. Derived from the row by `sessionOwner`.
 */
export type SessionOwner =
  | { kind: "standalone" }
  | { kind: "computer" }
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

type RoleFields = Pick<
  Doc<"sessions">,
  | "workStatus"
  | "projectId"
  | "coordinatorOf"
  | "previewOf"
  | "aveThreadOf"
  | "controlsComputer"
>;

/** What a session is (see `SessionOwner`). */
export function sessionOwner(session: RoleFields): SessionOwner {
  if (session.coordinatorOf !== undefined) return { kind: "project", projectId: session.coordinatorOf };
  if (session.previewOf !== undefined) return { kind: "projectPreview", projectId: session.previewOf };
  if (session.aveThreadOf !== undefined) return { kind: "ave", threadId: session.aveThreadOf };
  if (session.controlsComputer === true) return { kind: "computer" };
  return isProjectSession(session) ? { kind: "task" } : { kind: "standalone" };
}

/** True for work outside any project: the Sessions list and Board rows. */
export function isStandaloneSession(session: RoleFields): boolean {
  const { kind } = sessionOwner(session);
  return kind === "standalone" || kind === "computer";
}

/** The session a chat or link names by kind. */
export async function findEntitySession(
  db: DatabaseReader,
  kind: "session" | "project",
  id: string,
): Promise<Doc<"sessions"> | null> {
  if (kind === "session") {
    const sessionId = db.normalizeId("sessions", id);
    return sessionId ? await db.get(sessionId) : null;
  }
  const projectId = db.normalizeId("projects", id);
  return projectId ? await findCoordinatorSession(db, projectId) : null;
}

/**
 * The one rule for a read-only sandbox: a project coordinator's (plan
 * decision 6), a project preview's, which only pulls its branch, and those without
 * a repo. Every GitHub token such a sandbox gets is read-only
 * (`mintSandboxGitToken`): the env token at create, the clone, the runner's
 * refresh (its VM token carries `EVA_READ_ONLY_GIT_CLAIM`) and the credential
 * helper (`sandboxGitCredentials.resolveCredentialRequest`).
 */
export function isReadOnlySandboxOwner(owner: SessionOwner): boolean {
  return (
    owner.kind === "project" ||
    owner.kind === "projectPreview" ||
    owner.kind === "computer" ||
    owner.kind === "ave"
  );
}

/** How a session's sandbox boots, by its owner. */
export interface SessionSandboxProfile {
  vcpus: number | undefined;
  runsServices: boolean;
  ports: readonly number[] | undefined;
  holdsRepo: boolean;
  computerId?: Id<"computers">;
  controlsComputer?: boolean;
}

const WITHOUT_SERVICES = {
  runsServices: false,
  ports: [EDITOR_PORT, DESKTOP_PORT],
} as const;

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
 * access to that repo. The same goes for a chat that works on a computer itself,
 * which has no repo. Unknown owner: the default.
 */
export function sessionSandboxProfile(
  owner: SessionOwner | undefined,
): SessionSandboxProfile {
  switch (owner?.kind) {
    case "project":
      return { ...WITHOUT_SERVICES, vcpus: COORDINATOR_VCPUS, holdsRepo: true };
    case "ave":
      return { ...WITHOUT_SERVICES, vcpus: COORDINATOR_VCPUS, holdsRepo: false };
    case "computer":
      return { ...WITHOUT_SERVICES, vcpus: undefined, holdsRepo: false, controlsComputer: true };
    default:
      return { vcpus: undefined, runsServices: true, ports: undefined, holdsRepo: true };
  }
}

/**
 * Who may run a session's sandbox and its MCP tools: anyone with access to
 * its repo, and a user in their own Manager Ave session.
 */
export function canUseSessionSandbox(
  session: Pick<Doc<"sessions">, "aveThreadOf" | "userId">,
  userId: Id<"users">,
  repoAccess: () => Promise<boolean>,
): Promise<boolean> {
  if (session.aveThreadOf !== undefined && session.userId === userId) {
    return Promise.resolve(true);
  }
  return repoAccess();
}

/** Throws unless the session is work outside any project. */
export function assertStandaloneSession(
  session: RoleFields,
  action: string,
): void {
  if (!isStandaloneSession(session)) {
    throw new Error(`A ${sessionOwner(session).kind}'s session cannot ${action}.`);
  }
}

/** Throws for a chat that works on a computer itself: it has no code, and only its person starts its work. */
export function assertWorksOnCode(session: RoleFields, action: string): void {
  if (sessionOwner(session).kind === "computer") {
    throw new Error(`A chat that works on your computer itself cannot ${action}.`);
  }
}

/** A project's coordinator chat session. */
export async function findCoordinatorSession(
  db: DatabaseReader,
  projectId: Id<"projects">,
): Promise<Doc<"sessions"> | null> {
  return await db
    .query("sessions")
    .withIndex("by_coordinator_of", (q) => q.eq("coordinatorOf", projectId))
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

/** A project's preview session. */
export async function findProjectPreviewSession(
  db: DatabaseReader,
  projectId: Id<"projects">,
): Promise<Doc<"sessions"> | null> {
  return await db
    .query("sessions")
    .withIndex("by_preview_of", (q) => q.eq("previewOf", projectId))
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

export function activeStandaloneSessions(db: DatabaseReader, repoId: Id<"githubRepos">) {
  return db.query("sessions").withIndex("by_active_standalone", q =>
    q.eq("repoId", repoId).eq("status", "active").eq("deletedAt", undefined)
      .eq("archive.archivedAt", undefined).eq("projectId", undefined)
      .eq("coordinatorOf", undefined).eq("previewOf", undefined).eq("aveThreadOf", undefined),
  );
}
