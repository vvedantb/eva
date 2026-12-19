import { v, type Infer } from "convex/values";
import type { FilterBuilder, NamedTableInfo } from "convex/server";
import type { DataModel, Doc, Id } from "../_generated/dataModel";
import type { DatabaseReader } from "../_generated/server";
import { COORDINATOR_VCPUS } from "../_sandbox/provider";
import { DESKTOP_PORT, EDITOR_PORT } from "@eva/shared/sandboxPorts";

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
  v.object({ kind: v.literal("ave"), threadId: v.id("aveThreads") }),
);

export type SessionOwner = Infer<typeof sessionOwnerValidator>;

export const ownedSessionOwnerValidator = v.union(
  v.object({ kind: v.literal("task"), taskId: v.id("agentTasks") }),
  v.object({ kind: v.literal("project"), projectId: v.id("projects") }),
);
export type OwnedSessionOwner = Extract<
  SessionOwner,
  { kind: "task" } | { kind: "project" }
>;

type OwnerFields = Pick<Doc<"sessions">, "owner">;

export function sessionRecordTaskId(
  session: OwnerFields,
): Id<"agentTasks"> | undefined {
  const owner = sessionOwner(session);
  return owner.kind === "standalone" || owner.kind === "task"
    ? owner.taskId
    : undefined;
}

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

export function standaloneOnly(
  q: FilterBuilder<NamedTableInfo<DataModel, "sessions">>,
) {
  return q.eq(q.field("owner.kind"), "standalone");
}

type WorkTask = Pick<Doc<"agentTasks">, "_id">;

export type WorkTarget = WorkTask | OwnerEntity;

export function workSessionOwner(target: WorkTarget): OwnedSessionOwner {
  if (!("kind" in target)) return { kind: "task", taskId: target._id };
  return target.kind === "task"
    ? { kind: "task", taskId: target.task._id }
    : { kind: "project", projectId: target.project._id };
}

export async function findWorkSession(
  db: DatabaseReader,
  target: WorkTarget,
): Promise<Doc<"sessions"> | null> {
  return await findOwnedSession(db, workSessionOwner(target));
}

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
  if (session.owner.kind === "ave" && session.userId === userId) {
    return Promise.resolve(true);
  }
  return repoAccess();
}

export function sessionOwnerTaskId(
  session: OwnerFields,
): Id<"agentTasks"> | undefined {
  const owner = sessionOwner(session);
  return owner.kind === "task" ? owner.taskId : undefined;
}

export function sessionOwnerProjectId(
  session: OwnerFields,
): Id<"projects"> | undefined {
  const owner = sessionOwner(session);
  return owner.kind === "project" ? owner.projectId : undefined;
}

export function sessionWorkEntityId(
  session: OwnerFields,
): Id<"agentTasks"> | Id<"projects"> | undefined {
  return sessionRecordTaskId(session) ?? sessionOwnerProjectId(session);
}

export function sessionOwnerEntityId(
  session: OwnerFields,
): Id<"agentTasks"> | Id<"projects"> | undefined {
  return sessionOwnerTaskId(session) ?? sessionOwnerProjectId(session);
}

export function assertStandaloneSession(
  session: OwnerFields,
  action: string,
): void {
  const owner = sessionOwner(session);
  if (owner.kind !== "standalone") {
    throw new Error(`A ${owner.kind}'s session cannot ${action}.`);
  }
}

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

export type OwnerEntity =
  | { kind: "task"; task: Doc<"agentTasks"> }
  | { kind: "project"; project: Doc<"projects"> };

export type OwnerChat = {
  session: Doc<"sessions">;
  chat: Doc<"sessionChats">;
};

