import { inactiveSandboxPatch } from "../_sandbox/startup";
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
import { resolveProjectBranchName } from "../_git/branchNames";
import {
  ensureMainChat,
  findMainChat,
  type ChatSettingsSource,
} from "../_sessionChats/helpers";
import { resolveSessionBaseBranch } from "./baseBranch";
import { projectTaskModel } from "../_projects/modelBudget";
import {
  archiveSession,
  isSessionArchived,
  unarchiveSession,
} from "./archive";
import {
  findCoordinatorSession,
  findOwnedSession,
  findProjectPreviewSession,
  type OwnedSessionOwner,
  type OwnerChat,
  type OwnerEntity,
} from "./owner";
import { coordinatorProjectId, loadWorkSession } from "./record";
import { workChatSeed } from "./work";
import { requestSessionSandboxStop } from "./sandbox";
import { isTerminalTaskStatus } from "./finishedTaskSession";
import { hasOpenChatTurn } from "../_chat/turnProjection";
import { markAllRunningExited } from "../backgroundProcesses";
import { nextSandboxStartAttempt } from "../_sandbox/transitions";
import { resolveDefaultProviderAccountId } from "../_userProviderAccounts/defaults";

type TaskStatus = NonNullable<Doc<"sessions">["workStatus"]>;

/** A session and its main chat, made on first use. */
export type OwnedSessionContext = {
  session: Doc<"sessions">;
  mainChat: Doc<"sessionChats">;
};

export type { OwnerChat, OwnerEntity };

/** Loads what an owned-session target names: the work session with its record, or the project. */
export async function loadOwnerEntity(
  db: DatabaseReader,
  owner: OwnedSessionOwner,
): Promise<OwnerEntity | null> {
  if (owner.kind === "work") {
    const session = await loadWorkSession(db, owner.sessionId);
    return session ? { kind: "work", session } : null;
  }
  const project = await db.get(owner.projectId);
  return project ? { kind: "project", project } : null;
}

/** True when a project no longer keeps its coordinator live (archived or done). */
export function projectRetiresSession(
  project: Pick<Doc<"projects">, "archivedAt" | "completedAt">,
): boolean {
  return project.archivedAt !== undefined || project.completedAt !== undefined;
}

/** Unarchives a coordinator session whose project is live again. */
export async function reviveCoordinatorSession(
  ctx: MutationCtx,
  session: Doc<"sessions">,
): Promise<Doc<"sessions">> {
  const projectId = coordinatorProjectId(session);
  if (projectId === undefined || !isSessionArchived(session)) return session;
  const project = await ctx.db.get(projectId);
  if (!project || projectRetiresSession(project)) return session;
  await unarchiveSession(ctx, session._id, { touch: false });
  return { ...session, archive: undefined };
}

async function insertCoordinatorSession(
  ctx: MutationCtx,
  project: Doc<"projects">,
): Promise<Doc<"sessions">> {
  const repo = await ctx.db.get(project.repoId);
  if (!repo) throw new Error("Repository not found");
  const now = Date.now();
  const sessionId = await ctx.db.insert("sessions", {
    repoId: project.repoId,
    userId: project.userId,
    createdBy: project.userId,
    title: project.title,
    coordinatorOf: project._id,
    status: "closed",
    numId: await allocateNumId(ctx.db, project.repoId, "sessions"),
    branchName: resolveProjectBranchName(project._id, project),
    baseBranch: resolveSessionBaseBranch({ baseBranch: project.baseBranch }, repo),
    createdAt: now,
    updatedAt: now,
  });
  const session = await ctx.db.get(sessionId);
  if (!session) throw new Error("Coordinator session was not created");
  return session;
}

/**
 * A project's coordinator session and its main chat, made on first use (new
 * rows carry `coordinatorOf` and no owner). An archived coordinator of a live
 * project is revived.
 */
export async function ensureCoordinatorSession(
  ctx: MutationCtx,
  project: Doc<"projects">,
): Promise<OwnedSessionContext> {
  const found = await findCoordinatorSession(ctx.db, project._id);
  const session = found
    ? await reviveCoordinatorSession(ctx, found)
    : await insertCoordinatorSession(ctx, project);
  const mainChat =
    (await findMainChat(ctx.db, session._id)) ??
    (await ensureMainChat(
      ctx,
      session,
      chatSeedFields(await chatSeedSettings(ctx.db, { kind: "project", project })),
    ));
  return { session, mainChat };
}

/** The session and main chat of a piece of work or of a project's coordinator, made on first use. */
export async function ensureOwnerChat(
  ctx: MutationCtx,
  entity: OwnerEntity,
): Promise<OwnerChat> {
  if (entity.kind === "project") {
    const { session, mainChat } = await ensureCoordinatorSession(ctx, entity.project);
    return { session, chat: mainChat };
  }
  const { session } = entity;
  const chat =
    (await findMainChat(ctx.db, session._id)) ??
    (await ensureMainChat(
      ctx,
      session,
      await workChatSeed(ctx.db, {
        repoId: session.repoId,
        projectId: session.projectId,
        userId: session.createdBy ?? session.userId,
      }),
    ));
  return { session, chat };
}

/** The model and traits a new chat starts on (see `chatSeedSettings`). */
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

/** See `chatSeedValidator`. */
export type ChatSeed = typeof chatSeedValidator.type;

/** The model and traits a work or coordinator chat starts on: the project's model budget for project work, else the repo's defaults. */
export async function chatSeedSettings(
  db: DatabaseReader,
  entity: OwnerEntity,
): Promise<ChatSeed> {
  const repoId =
    entity.kind === "work" ? entity.session.repoId : entity.project.repoId;
  const projectId =
    entity.kind === "work" ? entity.session.projectId : undefined;
  const [repo, project] = await Promise.all([
    db.get(repoId),
    projectId !== undefined ? db.get(projectId) : null,
  ]);
  const model =
    projectId !== undefined
      ? projectTaskModel(project)
      : normalizeAIModel(repo?.defaultModel);
  const providerAccountId = await resolveDefaultProviderAccountId(
    db,
    entity.kind === "work"
      ? (entity.session.createdBy ?? entity.session.userId)
      : entity.project.userId,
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

/** A chat seed as the fields a new chat row stores. */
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

/** Whether an owned session has an open turn or a sandbox in transition. */
export interface OwnedSessionActivity {
  session: Doc<"sessions"> | null;
  turnOpen: boolean;
  busy: boolean;
}

/** See `OwnedSessionActivity`. */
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

/** True while an owned session runs a turn or its sandbox starts or stops. */
export async function ownedSessionBusy(
  db: DatabaseReader,
  owner: OwnedSessionOwner,
): Promise<boolean> {
  return (await ownedSessionActivity(db, owner)).busy;
}

/** Copies a project's title and base branch onto its coordinator session. */
export async function mirrorProjectIntoCoordinator(
  ctx: MutationCtx,
  project: Doc<"projects">,
): Promise<void> {
  const session = await findCoordinatorSession(ctx.db, project._id);
  if (!session) return;
  const repo = await ctx.db.get(session.repoId);
  const baseBranch = resolveSessionBaseBranch({ baseBranch: project.baseBranch }, repo);
  if (session.title === project.title && session.baseBranch === baseBranch) return;
  await ctx.db.patch(session._id, { title: project.title, baseBranch });
}

const BRANCH_SYNC_RETRY_MS = 60_000;

/** Moves a coordinator session onto its project's branch, resetting its sandbox once it is idle. */
export async function syncProjectSessionBranch(
  ctx: MutationCtx,
  projectId: Id<"projects">,
): Promise<void> {
  const [project, session] = await Promise.all([
    ctx.db.get(projectId),
    findCoordinatorSession(ctx.db, projectId),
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
    ...inactiveSandboxPatch("closed"),
    sandboxStartAttempt: nextSandboxStartAttempt(session.sandboxStartAttempt),
    ptySessionId: undefined,
    sandboxBranch: undefined,
    sandboxGitSync: undefined,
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

/** The sandbox status of a project's coordinator. */
export async function projectSandboxStatus(
  db: DatabaseReader,
  project: Pick<Doc<"projects">, "_id">,
): Promise<Doc<"sessions">["status"] | undefined> {
  return (await findCoordinatorSession(db, project._id))?.status;
}

const LIVE_SANDBOX_STATUSES = ["active", "starting", "stopping"] as const;

/** True while a sandbox is up or in transition. */
export function isLiveSandboxStatus(status: Doc<"sessions">["status"]): boolean {
  return LIVE_SANDBOX_STATUSES.some((live) => live === status);
}

/**
 * Live sandbox statuses in the given repos, keyed by owner: the session id
 * for work, the project id for coordinators.
 */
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
    const projectId = coordinatorProjectId(session);
    const ownerId = kind === "project" ? projectId : projectId === undefined ? session._id : undefined;
    if (ownerId) byOwner.set(String(ownerId), session.status);
  }
  return byOwner;
}

/** Stops an owned session's sandbox and archives it. */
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

/** Unarchives an archived owned session. */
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

/** Retires a work session when its status turns Done or Cancelled, and revives it when it leaves them. */
export async function syncOwnedSessionWithTaskStatus(
  ctx: MutationCtx,
  session: Pick<Doc<"sessions">, "_id">,
  previous: TaskStatus,
  next: TaskStatus,
): Promise<void> {
  await syncOwnedSessionWithTerminal(
    ctx,
    { kind: "work", sessionId: session._id },
    isTerminalTaskStatus(previous),
    isTerminalTaskStatus(next),
  );
}

/** Retires or revives a project's coordinator (and stops its preview) with the project's state. */
export async function syncProjectSession(
  ctx: MutationCtx,
  projectId: Id<"projects">,
): Promise<void> {
  const [project, session] = await Promise.all([
    ctx.db.get(projectId),
    findCoordinatorSession(ctx.db, projectId),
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
