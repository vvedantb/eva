import { READ_PAGE_SIZE, pagedReader, readAllPages } from "../_shared/readLimits";
import { v } from "convex/values";
import { internal } from "../_generated/api";
import type { Doc, Id } from "../_generated/dataModel";
import {
  internalMutation,
  type DatabaseReader,
  type MutationCtx,
} from "../_generated/server";
import { allocateNumId } from "../numId";
import {
  aiModelValidator,
  getAIModelProvider,
  normalizeAIModel,
  reasoningLevelValidator,
} from "../validators";
import {
  resolveProjectBranchName,
  taskBranchName,
} from "../_git/branchNames";
import {
  ensureMainChat,
  findMainChat,
  type ChatSettingsSource,
} from "../_sessionChats/helpers";
import { resolveSessionBaseBranch } from "./baseBranch";
import { projectTaskModel } from "../_projects/modelBudget";
import { loadTaskBaseBranch } from "../_agentTasks/resolveBaseBranch";
import { insertSessionRepos } from "./repos";
import {
  archiveSession,
  isSessionArchived,
  unarchiveSession,
} from "./archive";
import {
  findOwnedSession,
  findProjectPreviewSession,
  findWorkSession,
  sessionOwnerProjectId,
  sessionRecordTaskId,
  workSessionOwner,
  type OwnedSessionOwner,
  type OwnerChat,
  type SessionOwner,
  type OwnerEntity,
} from "./owner";
import { requestSessionSandboxStop } from "./sandbox";
import { isTerminalTaskStatus } from "./finishedTaskSession";
import { hasOpenChatTurn } from "../_chat/turnProjection";
import { markAllRunningExited } from "../backgroundProcesses";
import { nextSandboxStartAttempt } from "../_sandbox/transitions";
import { resolveDefaultProviderAccountId } from "../_userProviderAccounts/defaults";

export type OwnedSessionContext = {
  session: Doc<"sessions">;
  mainChat: Doc<"sessionChats">;
};

export type { OwnerChat, OwnerEntity };

export async function loadOwnerEntity(
  db: DatabaseReader,
  owner: OwnedSessionOwner,
): Promise<OwnerEntity | null> {
  if (owner.kind === "task") {
    const task = await db.get(owner.taskId);
    return task ? { kind: "task", task } : null;
  }
  const project = await db.get(owner.projectId);
  return project ? { kind: "project", project } : null;
}

export async function ensureWorkSession(
  ctx: MutationCtx,
  target: OwnerEntity,
  seed?: ChatSettingsSource,
): Promise<OwnedSessionContext> {
  const found = await findWorkSession(ctx.db, target);
  const existing = found && (await reviveCoordinatorSession(ctx, found));
  const settings = async () =>
    seed ?? chatSeedFields(await chatSeedSettings(ctx.db, target));
  if (existing) {
    const mainChat = await findMainChat(ctx.db, existing._id);
    return {
      session: existing,
      mainChat: mainChat ?? (await ensureMainChat(ctx, existing, await settings())),
    };
  }
  const session = await insertWorkSession(ctx, target);
  return {
    session,
    mainChat: await ensureMainChat(ctx, session, await settings()),
  };
}

export async function ensureNewTaskSession(
  ctx: MutationCtx,
  taskId: Id<"agentTasks">,
): Promise<void> {
  const task = await ctx.db.get(taskId);
  if (task) await ensureWorkSession(ctx, { kind: "task", task });
}

export function projectRetiresSession(
  project: Pick<Doc<"projects">, "archivedAt" | "completedAt">,
): boolean {
  return project.archivedAt !== undefined || project.completedAt !== undefined;
}

export async function reviveCoordinatorSession(
  ctx: MutationCtx,
  session: Doc<"sessions">,
): Promise<Doc<"sessions">> {
  const projectId = sessionOwnerProjectId(session);
  if (projectId === undefined || !isSessionArchived(session)) return session;
  const project = await ctx.db.get(projectId);
  if (!project || projectRetiresSession(project)) return session;
  await unarchiveSession(ctx, session._id, { touch: false });
  return { ...session, archive: undefined };
}

function insertedSessionOwner(target: OwnerEntity): SessionOwner {
  return target.kind === "task" && target.task.projectId === undefined
    ? { kind: "standalone", taskId: target.task._id }
    : workSessionOwner(target);
}

export async function insertWorkSession(
  ctx: MutationCtx,
  target: OwnerEntity,
): Promise<Doc<"sessions">> {
  const owner = insertedSessionOwner(target);
  if (owner.kind === "standalone" && target.kind === "task" && target.task.origin !== "session") {
    await ctx.db.patch(target.task._id, { origin: "session" });
  }
  const seed = await ownedSessionSeed(ctx.db, target);
  const repo = await ctx.db.get(seed.repoId);
  if (!repo) throw new Error("Repository not found");
  const sessionId = await ctx.db.insert("sessions", {
    repoId: seed.repoId,
    userId: seed.userId,
    createdBy: seed.userId,
    title: seed.title,
    owner,
    status: "closed",
    numId: await allocateNumId(ctx.db, seed.repoId, "sessions"),
    branchName: seed.branchName,
    baseBranch: resolveSessionBaseBranch({ baseBranch: seed.baseBranch }, repo),
    updatedAt: Date.now(),
  });
  await insertSessionRepos(
    ctx,
    { sessionId, branchName: seed.branchName },
    await taskLinkedRepos(ctx.db, target, seed.repoId),
    true,
  );
  const session = await ctx.db.get(sessionId);
  if (!session) throw new Error("Owned session was not created");
  return session;
}

async function taskLinkedRepos(
  db: DatabaseReader,
  target: OwnerEntity,
  primaryRepoId: Id<"githubRepos">,
): Promise<Doc<"githubRepos">[]> {
  if (target.kind !== "task") return [];
  const ids = (target.task.linkedRepoIds ?? []).filter(
    (id) => id !== primaryRepoId,
  );
  const repos = await Promise.all(ids.map((id) => db.get(id)));
  return repos.filter((repo) => repo !== null);
}

export async function ensureTaskChat(
  ctx: MutationCtx,
  task: Doc<"agentTasks">,
): Promise<{ session: Doc<"sessions">; chat: Doc<"sessionChats"> }> {
  const { session, mainChat } = await ensureWorkSession(ctx, {
    kind: "task",
    task,
  });
  return { session, chat: mainChat };
}

export async function ensureOwnerChat(
  ctx: MutationCtx,
  entity: OwnerEntity,
): Promise<OwnerChat> {
  if (entity.kind === "task") return await ensureTaskChat(ctx, entity.task);
  const { session, mainChat } = await ensureWorkSession(ctx, entity);
  return { session, chat: mainChat };
}

export const chatSeedValidator = v.object({
  model: aiModelValidator,
  traits: v.object({
    effortLevel: v.optional(reasoningLevelValidator),
    thinkingEnabled: v.optional(v.boolean()),
    use1mContext: v.optional(v.boolean()),
    fastMode: v.optional(v.boolean()),
  }),
  providerAccountId: v.optional(v.id("userProviderAccounts")),
});

export type ChatSeed = typeof chatSeedValidator.type;

export async function chatSeedSettings(
  db: DatabaseReader,
  entity: OwnerEntity,
): Promise<ChatSeed> {
  const repoId =
    entity.kind === "task" ? entity.task.repoId : entity.project.repoId;
  const projectId =
    entity.kind === "task" ? entity.task.projectId : undefined;
  const [repo, project] = await Promise.all([
    repoId !== undefined ? db.get(repoId) : null,
    projectId !== undefined ? db.get(projectId) : null,
  ]);
  const model =
    projectId !== undefined
      ? projectTaskModel(project)
      : normalizeAIModel(repo?.defaultModel);
  const providerAccountId = await resolveDefaultProviderAccountId(
    db,
    entity.kind === "task" ? entity.task.createdBy : entity.project.userId,
    model,
  );
  return {
    model,
    ...(providerAccountId !== undefined ? { providerAccountId } : {}),
    traits: {
      effortLevel: repo?.defaultReasoningLevel,
      thinkingEnabled: repo?.defaultThinkingEnabled,
      use1mContext: repo?.defaultUse1mContext,
      fastMode: repo?.defaultFastMode,
    },
  };
}

export function chatSeedFields(seed: ChatSeed): ChatSettingsSource {
  return {
    lastModel: seed.model,
    provider: getAIModelProvider(seed.model),
    providerAccountId: seed.providerAccountId,
    lastReasoningLevel: seed.traits.effortLevel,
    lastThinkingEnabled: seed.traits.thinkingEnabled,
    lastUse1mContext: seed.traits.use1mContext,
    lastFastMode: seed.traits.fastMode,
  };
}

async function ownedSessionSeed(db: DatabaseReader, entity: OwnerEntity) {
  if (entity.kind === "task") {
    const { task } = entity;
    if (!task.repoId) throw new Error("Task has no repository");
    return {
      repoId: task.repoId,
      userId: task.createdBy,
      title: task.title,
      branchName: taskBranchName(task),
      baseBranch: await loadTaskBaseBranch(db, task),
    };
  }
  const { project } = entity;
  return {
    repoId: project.repoId,
    userId: project.userId,
    title: project.title,
    branchName: resolveProjectBranchName(project._id, project),
    baseBranch: project.baseBranch,
  };
}

export interface OwnedSessionActivity {
  session: Doc<"sessions"> | null;
  turnOpen: boolean;
  busy: boolean;
}

export async function ownedSessionActivity(
  db: DatabaseReader,
  owner: OwnedSessionOwner,
): Promise<OwnedSessionActivity> {
  const session = await findOwnedSession(db, owner);
  if (!session) return { session: null, turnOpen: false, busy: false };
  const turnOpen = await hasOpenChatTurn(db, session._id);
  return {
    session,
    turnOpen,
    busy:
      turnOpen ||
      session.status === "starting" ||
      session.status === "stopping",
  };
}

export async function ownedSessionBusy(
  db: DatabaseReader,
  owner: OwnedSessionOwner,
): Promise<boolean> {
  return (await ownedSessionActivity(db, owner)).busy;
}

export async function mirrorOwnerIntoSession(
  ctx: MutationCtx,
  entity: OwnerEntity,
): Promise<void> {
  const session = await findWorkSession(ctx.db, entity);
  if (!session) return;
  const [seed, repo] = await Promise.all([
    ownedSessionSeed(ctx.db, entity),
    ctx.db.get(session.repoId),
  ]);
  const baseBranch = resolveSessionBaseBranch(
    { baseBranch: seed.baseBranch },
    repo,
  );
  if (session.title === seed.title && session.baseBranch === baseBranch) {
    return;
  }
  await ctx.db.patch(session._id, { title: seed.title, baseBranch });
}

const BRANCH_SYNC_RETRY_MS = 60_000;

export async function syncProjectSessionBranch(
  ctx: MutationCtx,
  projectId: Id<"projects">,
): Promise<void> {
  const [project, session] = await Promise.all([
    ctx.db.get(projectId),
    findOwnedSession(ctx.db, { kind: "project", projectId }),
  ]);
  if (!project || !session) return;
  const branchName = resolveProjectBranchName(project._id, project);
  if (session.branchName === branchName) return;
  if (await ownedSessionBusy(ctx.db, { kind: "project", projectId })) {
    await ctx.scheduler.runAfter(
      BRANCH_SYNC_RETRY_MS,
      internal._sessions.ownedSession.syncProjectSessionBranchLater,
      { projectId },
    );
    return;
  }
  if (session.sandboxId !== undefined) {
    await ctx.scheduler.runAfter(0, internal.sandbox.deleteSandbox, {
      sandboxId: session.sandboxId,
      repoId: session.repoId,
    });
  }
  await markAllRunningExited(ctx.db, session._id);
  await ctx.db.patch(session._id, {
    branchName,
    sandboxId: undefined,
    status: "closed",
    sandboxStartAttempt: nextSandboxStartAttempt(session.sandboxStartAttempt),
    ptySessionId: undefined,
    sandboxBranch: undefined,
    sandboxGitSync: undefined,
    updatedAt: Date.now(),
  });
}

export const syncProjectSessionBranchLater = internalMutation({
  args: { projectId: v.id("projects") },
  returns: v.null(),
  handler: async (ctx, args) => {
    await syncProjectSessionBranch(ctx, args.projectId);
    return null;
  },
});


export async function projectSandboxStatus(
  db: DatabaseReader,
  project: Pick<Doc<"projects">, "_id">,
): Promise<Doc<"sessions">["status"] | undefined> {
  const session = await findOwnedSession(db, {
    kind: "project",
    projectId: project._id,
  });
  return session?.status;
}

type TaskStatusSource = Pick<Doc<"agentTasks">, "_id">;

export async function taskSandboxStatus(
  db: DatabaseReader,
  task: TaskStatusSource,
): Promise<Doc<"sessions">["status"] | undefined> {
  return (await findWorkSession(db, task))?.status;
}

export async function liveTaskSandboxStatuses(
  db: DatabaseReader,
  repoIds: Iterable<Id<"githubRepos">>,
): Promise<(task: TaskStatusSource) => Doc<"sessions">["status"] | undefined> {
  const byTask = await liveOwnedSessionStatuses(db, repoIds, "task");
  return (task) => byTask.get(String(task._id));
}

const LIVE_SANDBOX_STATUSES = ["active", "starting", "stopping"] as const;

export function isLiveSandboxStatus(status: Doc<"sessions">["status"]): boolean {
  return LIVE_SANDBOX_STATUSES.some((live) => live === status);
}

export async function liveOwnedSessionStatuses(
  db: DatabaseReader,
  repoIds: Iterable<Id<"githubRepos">>,
  kind: OwnedSessionOwner["kind"],
): Promise<Map<string, Doc<"sessions">["status"]>> {
  const rows = await Promise.all(
    [...new Set(repoIds)].flatMap((repoId) =>
      LIVE_SANDBOX_STATUSES.map((status) =>
        readAllPages((cursor) =>
          pagedReader(db)
            .query("sessions")
            .withIndex("by_repo_and_status", (q) =>
              q.eq("repoId", repoId).eq("status", status),
            )
            .paginate({ cursor, numItems: READ_PAGE_SIZE }),
        ),
      ),
    ),
  );
  const byOwner = new Map<string, Doc<"sessions">["status"]>();
  for (const session of rows.flat()) {
    if (session.deletedAt !== undefined) continue;
    const ownerId =
      kind === "task"
        ? sessionRecordTaskId(session)
        : sessionOwnerProjectId(session);
    if (ownerId) byOwner.set(String(ownerId), session.status);
  }
  return byOwner;
}

export async function retireOwnedSession(
  ctx: MutationCtx,
  owner: OwnedSessionOwner,
): Promise<void> {
  const session = await findOwnedSession(ctx.db, owner);
  if (!session) return;
  if (session.status !== "closed") {
    await requestSessionSandboxStop(ctx, session._id, {
      stopReason: { kind: "task" },
    });
  }
  const stopped = await ctx.db.get(session._id);
  if (stopped) await archiveSession(ctx, stopped);
}

export async function detachOwnedSession(
  ctx: MutationCtx,
  taskId: Id<"agentTasks">,
): Promise<void> {
  const owner: OwnedSessionOwner = { kind: "task", taskId };
  const session = await findOwnedSession(ctx.db, owner);
  if (!session) return;
  await retireOwnedSession(ctx, owner);
  await ctx.db.patch(session._id, { deletedAt: Date.now() });
}

export function taskMoveDetachesSession(
  task: Pick<Doc<"agentTasks">, "repoId">,
  next: { repoId?: Id<"githubRepos"> },
): boolean {
  return next.repoId !== undefined && next.repoId !== task.repoId;
}

export async function reviveOwnedSession(
  ctx: MutationCtx,
  owner: OwnedSessionOwner,
): Promise<void> {
  const session = await findOwnedSession(ctx.db, owner);
  if (!session || !isSessionArchived(session)) return;
  await unarchiveSession(ctx, session._id, { touch: false });
}


async function syncOwnedSessionWithTerminal(
  ctx: MutationCtx,
  owner: OwnedSessionOwner,
  wasTerminal: boolean,
  isTerminal: boolean,
): Promise<void> {
  if (isTerminal && !wasTerminal) await retireOwnedSession(ctx, owner);
  if (wasTerminal && !isTerminal) await reviveOwnedSession(ctx, owner);
}

export async function syncOwnedSessionWithTaskStatus(
  ctx: MutationCtx,
  task: Pick<Doc<"agentTasks">, "_id">,
  previous: Doc<"agentTasks">["status"],
  next: Doc<"agentTasks">["status"],
): Promise<void> {
  const owner: OwnedSessionOwner = { kind: "task", taskId: task._id };
  await syncOwnedSessionWithTerminal(
    ctx,
    owner,
    isTerminalTaskStatus(previous),
    isTerminalTaskStatus(next),
  );
}

export async function syncProjectSession(
  ctx: MutationCtx,
  projectId: Id<"projects">,
): Promise<void> {
  const [project, session] = await Promise.all([
    ctx.db.get(projectId),
    findOwnedSession(ctx.db, { kind: "project", projectId }),
  ]);
  if (!project) return;
  const retired = projectRetiresSession(project);
  const preview = await findProjectPreviewSession(ctx.db, projectId);
  if (retired && preview && preview.status !== "closed") {
    await requestSessionSandboxStop(ctx, preview._id);
  }
  if (!session) return;
  await syncOwnedSessionWithTerminal(
    ctx,
    { kind: "project", projectId },
    isSessionArchived(session),
    retired,
  );
}

export const syncProjectSessionLifecycle = internalMutation({
  args: { projectId: v.id("projects") },
  returns: v.null(),
  handler: async (ctx, args) => {
    await syncProjectSession(ctx, args.projectId);
    return null;
  },
});
