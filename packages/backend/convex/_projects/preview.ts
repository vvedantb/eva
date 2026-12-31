import { v, type Infer } from "convex/values";
import {
  previewLogTail,
  projectPreviewState,
  type ProjectPreviewState,
} from "@eva/shared/projectPreview";
import { api, internal } from "../_generated/api";
import type { Doc, Id } from "../_generated/dataModel";
import {
  action,
  internalMutation,
  internalQuery,
  type DatabaseReader,
  type MutationCtx,
} from "../_generated/server";
import { authMutation, authQuery, hasRepoAccess } from "../functions";
import { resolveProjectBranchName } from "../_git/branchNames";
import { findProjectPreviewSession } from "../_sessions/owner";
import { resolveSessionBaseBranch } from "../_sessions/baseBranch";
import {
  requestSessionSandboxStart,
  requestSessionSandboxStop,
} from "../_sessions/sandbox";
import { projectRetiresSession } from "../_sessions/ownedSession";
import { projectPreviewSyncModeValidator } from "../_validators/tableFields";
import { claimLease } from "../_sandbox_runtime/daemonEntitySnapshot";
import { onProjectPreviewReady } from "./commentWork";
import { requestCoordinatorWake } from "./coordinatorWake";
import { LIST_LIMIT } from "../_shared/readLimits";
import { hasOpenReplyTurn } from "../_agentTasks/taskRunStatus";

type PreviewSyncMode = Infer<typeof projectPreviewSyncModeValidator>;

const SYNC_DEADLINE_PAST_ACTION_LIMIT_MS = 15 * 60_000;
const SYNC_LEASE_PAST_ACTION_LIMIT_MS = 11 * 60_000;
const SYNC_WAIT_MS = 5_000;

export const previewSyncArgs = {
  projectId: v.id("projects"),
  attempt: v.number(),
  mode: projectPreviewSyncModeValidator,
  sessionId: v.id("sessions"),
  sandboxId: v.string(),
  repoId: v.id("githubRepos"),
  branch: v.string(),
};

function previewSyncLeaseKey(sandboxId: string): string {
  return `preview-sync:${sandboxId}`;
}

export const projectPreviewStateValidator = v.union(
  v.object({ kind: v.literal("off") }),
  v.object({ kind: v.literal("paused"), commit: v.union(v.string(), v.null()) }),
  v.object({ kind: v.literal("stopped"), commit: v.union(v.string(), v.null()) }),
  v.object({ kind: v.literal("starting") }),
  v.object({
    kind: v.literal("syncing"),
    commit: v.union(v.string(), v.null()),
  }),
  v.object({ kind: v.literal("ready"), commit: v.string() }),
  v.object({
    kind: v.literal("failed"),
    commit: v.union(v.string(), v.null()),
    logTail: v.string(),
  }),
);

export const projectPreviewViewValidator = v.object({
  branch: v.string(),
  state: projectPreviewStateValidator,
  sandbox: v.union(
    v.null(),
    v.object({
      sessionId: v.id("sessions"),
      repoId: v.id("githubRepos"),
      status: v.string(),
      sandboxId: v.union(v.string(), v.null()),
      devPort: v.union(v.number(), v.null()),
    }),
  ),
});
export type ProjectPreviewView = Infer<typeof projectPreviewViewValidator>;

async function previewView(
  db: DatabaseReader,
  project: Doc<"projects">,
): Promise<ProjectPreviewView> {
  const session = await findProjectPreviewSession(db, project._id);
  const state: ProjectPreviewState = projectPreviewState(
    session,
    project.preview,
    project.previewStopped === true,
  );
  return {
    branch: resolveProjectBranchName(project._id, project),
    state,
    sandbox: session && {
      sessionId: session._id,
      repoId: session.repoId,
      status: session.status,
      sandboxId: session.sandboxId ?? null,
      devPort: session.devPort ?? null,
    },
  };
}

async function ensurePreviewSession(
  ctx: MutationCtx,
  project: Doc<"projects">,
): Promise<Doc<"sessions">> {
  const branchName = resolveProjectBranchName(project._id, project);
  const existing = await findProjectPreviewSession(ctx.db, project._id);
  if (existing) {
    if (existing.branchName === branchName) return existing;
    await ctx.db.patch(existing._id, { branchName });
    return { ...existing, branchName };
  }
  const repo = await ctx.db.get(project.repoId);
  if (!repo) throw new Error("Repository not found");
  const sessionId = await ctx.db.insert("sessions", {
    repoId: project.repoId,
    userId: project.userId,
    createdBy: project.userId,
    title: `${project.title} (preview)`,
    previewOf: project._id,
    status: "closed",
    branchName,
    baseBranch: resolveSessionBaseBranch(
      { baseBranch: project.baseBranch },
      repo,
    ),
    updatedAt: Date.now(),
  });
  const session = await ctx.db.get(sessionId);
  if (!session) throw new Error("Preview session was not created");
  return session;
}

/**
 * A project's shared preview is one hidden session (owner `projectPreview`)
 * that runs the project branch with the repo's own startup and background
 * commands, apart from the coordinator and task sandboxes, and runs no agent.
 * This starts its sandbox (created on first use; a moved project branch is
 * written to it first), or leaves a running one alone. It pauses when idle
 * like any session. A deleted or Done project has no preview. Every start
 * ends in a sync (`sandboxReady` → `requestProjectPreviewSync`). Starting
 * clears the person's Stop.
 */
export async function startProjectPreview(
  ctx: MutationCtx,
  project: Doc<"projects">,
): Promise<void> {
  if (projectRetiresSession(project)) {
    throw new Error("A deleted or Done project has no preview.");
  }
  if (project.previewStopped) {
    await ctx.db.patch(project._id, { previewStopped: undefined });
  }
  const session = await ensurePreviewSession(ctx, project);
  if (session.status === "active" || session.status === "starting") return;
  await requestSessionSandboxStart(ctx, session);
}

export async function requestProjectPreviewSync(
  ctx: MutationCtx,
  projectId: Id<"projects">,
  request: { mode: PreviewSyncMode; commit?: string },
): Promise<"scheduled" | "not_running"> {
  const project = await ctx.db.get(projectId);
  if (!project) return "not_running";
  const session = await findProjectPreviewSession(ctx.db, projectId);
  if (!session || session.status !== "active" || !session.sandboxId) {
    return "not_running";
  }
  const attempt = (project.preview?.attempt ?? 0) + 1;
  const restart =
    request.mode === "restart" ||
    (project.preview?.kind === "syncing" && project.preview.restart === true);
  await ctx.db.patch(projectId, {
    preview: {
      kind: "syncing",
      attempt,
      startedAt: Date.now(),
      ...(restart ? { restart } : {}),
      ...(request.commit !== undefined ? { commit: request.commit } : {}),
    },
  });
  await ctx.scheduler.runAfter(
    0,
    internal._projects.previewSync.syncProjectPreview,
    {
      projectId,
      attempt,
      mode: restart ? "restart" : request.mode,
      sessionId: session._id,
      sandboxId: session.sandboxId,
      repoId: session.repoId,
      branch: resolveProjectBranchName(projectId, project),
    },
  );
  await scheduleSyncExpiry(ctx, { projectId, attempt });
  return "scheduled";
}

async function scheduleSyncExpiry(
  ctx: MutationCtx,
  args: { projectId: Id<"projects">; attempt: number },
): Promise<void> {
  await ctx.scheduler.runAfter(
    SYNC_DEADLINE_PAST_ACTION_LIMIT_MS,
    internal._projects.preview.expirePreviewSync,
    args,
  );
}

/**
 * Lets one sync at a time work in the preview's sandbox. A later attempt
 * tries again until the one before it is done, and its deadline counts from
 * when it starts. Only the newest attempt may start.
 */
export const beginPreviewSync = internalMutation({
  args: previewSyncArgs,
  returns: v.union(v.id("daemonLaunchLeases"), v.null()),
  handler: async (ctx, args) => {
    const { projectId, attempt } = args;
    const preview = (await ctx.db.get(projectId))?.preview;
    if (preview?.kind !== "syncing" || preview.attempt !== attempt) return null;
    const leaseId = await claimLease(ctx, {
      entityId: previewSyncLeaseKey(args.sandboxId),
      ttlMs: SYNC_LEASE_PAST_ACTION_LIMIT_MS,
    });
    if (leaseId === null) {
      await ctx.scheduler.runAfter(
        SYNC_WAIT_MS,
        internal._projects.previewSync.syncProjectPreview,
        args,
      );
      return null;
    }
    await ctx.db.patch(projectId, {
      preview: { ...preview, startedAt: Date.now() },
    });
    await scheduleSyncExpiry(ctx, { projectId, attempt });
    return leaseId;
  },
});

async function failPreview(
  ctx: MutationCtx,
  project: Doc<"projects">,
  failure: { attempt: number; commit?: string; logTail: string },
): Promise<void> {
  const logTail = previewLogTail(failure.logTail);
  await ctx.db.patch(project._id, {
    preview: {
      kind: "failed",
      attempt: failure.attempt,
      logTail,
      at: Date.now(),
      ...(failure.commit !== undefined ? { commit: failure.commit } : {}),
    },
  });
  const commit = failure.commit?.slice(0, 12) ?? "unknown commit";
  await requestCoordinatorWake(ctx, {
    projectId: project._id,
    reason: "preview_failed",
    key: `preview:${failure.attempt}`,
    text: `The project preview failed on ${commit}. Last log lines:\n${logTail}\nRead more with get_project_preview_logs. Start a task for a code or config fix: its merge syncs the preview again. When no code change is needed, use restart_project_preview to try again; it also repeats the sync commands that did not finish.`,
  });
}

export async function notePreviewStartupFailure(
  ctx: MutationCtx,
  projectId: Id<"projects">,
  error: string,
): Promise<void> {
  const project = await ctx.db.get(projectId);
  if (!project) return;
  await failPreview(ctx, project, {
    attempt: (project.preview?.attempt ?? 0) + 1,
    commit: project.preview?.commit,
    logTail: error,
  });
}

export const isCurrentPreviewSync = internalQuery({
  args: { projectId: v.id("projects"), attempt: v.number() },
  returns: v.boolean(),
  handler: async (ctx, args) => {
    const project = await ctx.db.get(args.projectId);
    return (
      project?.preview?.kind === "syncing" &&
      project.preview.attempt === args.attempt
    );
  },
});

export const notePreviewSyncCommit = internalMutation({
  args: {
    projectId: v.id("projects"),
    attempt: v.number(),
    commit: v.string(),
  },
  returns: v.null(),
  handler: async (ctx, args) => {
    const project = await ctx.db.get(args.projectId);
    const preview = project?.preview;
    if (preview?.kind !== "syncing" || preview.attempt !== args.attempt) {
      return null;
    }
    await ctx.db.patch(args.projectId, {
      preview: { ...preview, commit: args.commit },
    });
    return null;
  },
});

/** Fails a sync whose action died without an outcome, so it never stays "syncing". */
export const expirePreviewSync = internalMutation({
  args: { projectId: v.id("projects"), attempt: v.number() },
  returns: v.null(),
  handler: async (ctx, args) => {
    const project = await ctx.db.get(args.projectId);
    const preview = project?.preview;
    if (!project || preview?.kind !== "syncing" || preview.attempt !== args.attempt) {
      return null;
    }
    if (Date.now() < preview.startedAt + SYNC_DEADLINE_PAST_ACTION_LIMIT_MS) {
      return null;
    }
    console.error(
      `[projectPreview] sync project=${args.projectId} attempt=${args.attempt} did not finish in ${SYNC_DEADLINE_PAST_ACTION_LIMIT_MS / 60_000} minutes`,
    );
    await failPreview(ctx, project, {
      attempt: args.attempt,
      commit: preview.commit,
      logTail: `The preview sync did not finish in ${SYNC_DEADLINE_PAST_ACTION_LIMIT_MS / 60_000} minutes. A sync command (migration or seed) may hang; read get_project_preview_logs.`,
    });
    return null;
  },
});

export const finishPreviewSync = internalMutation({
  args: {
    projectId: v.id("projects"),
    attempt: v.number(),
    outcome: v.union(
      v.object({ kind: v.literal("ready"), commit: v.string() }),
      v.object({
        kind: v.literal("failed"),
        commit: v.optional(v.string()),
        logTail: v.string(),
      }),
    ),
  },
  returns: v.null(),
  handler: async (ctx, args) => {
    const project = await ctx.db.get(args.projectId);
    const preview = project?.preview;
    if (
      !project ||
      preview?.kind !== "syncing" ||
      preview.attempt !== args.attempt
    ) {
      return null;
    }
    if (args.outcome.kind === "ready") {
      await ctx.db.patch(args.projectId, {
        preview: {
          kind: "ready",
          attempt: args.attempt,
          commit: args.outcome.commit,
          at: Date.now(),
        },
      });
      await onProjectPreviewReady(ctx, args.projectId, {
        attempt: args.attempt,
        commit: args.outcome.commit,
      });
      return null;
    }
    await failPreview(ctx, project, {
      attempt: args.attempt,
      commit: args.outcome.commit,
      logTail: args.outcome.logTail,
    });
    return null;
  },
});

/** The project's preview: its state, branch and sandbox. Null without access. */
export const getPreview = authQuery({
  args: { projectId: v.id("projects") },
  returns: v.union(projectPreviewViewValidator, v.null()),
  handler: async (ctx, args) => {
    const project = await ctx.db.get(args.projectId);
    if (!project || !(await hasRepoAccess(ctx.db, project.repoId, ctx.userId))) {
      return null;
    }
    return await previewView(ctx.db, project);
  },
});

/**
 * True while any live task of the project has a turn open: its merges change
 * what the project preview shows. False without access.
 */
export const tasksWorking = authQuery({
  args: { projectId: v.id("projects") },
  returns: v.boolean(),
  handler: async (ctx, args) => {
    const project = await ctx.db.get(args.projectId);
    if (!project || !(await hasRepoAccess(ctx.db, project.repoId, ctx.userId))) {
      return false;
    }
    const sessions = await ctx.db
      .query("sessions")
      .withIndex("by_project_deleted_pr", (q) =>
        q.eq("projectId", args.projectId).eq("deletedAt", undefined),
      )
      .take(LIST_LIMIT);
    for (const session of sessions) {
      if (await hasOpenReplyTurn(ctx.db, session._id)) return true;
    }
    return false;
  },
});

export const startPreview = authMutation({
  args: { projectId: v.id("projects") },
  returns: v.null(),
  handler: async (ctx, args) => {
    const project = await ctx.db.get(args.projectId);
    if (!project || !(await hasRepoAccess(ctx.db, project.repoId, ctx.userId))) {
      throw new Error("Project not found");
    }
    await startProjectPreview(ctx, project);
    return null;
  },
});

/**
 * The Stop item: stops the preview's sandbox and marks it stopped by the
 * person, so the tab's auto-start leaves it alone until `startPreview`.
 */
export const stopPreview = authMutation({
  args: { projectId: v.id("projects") },
  returns: v.null(),
  handler: async (ctx, args) => {
    const project = await ctx.db.get(args.projectId);
    if (!project || !(await hasRepoAccess(ctx.db, project.repoId, ctx.userId))) {
      throw new Error("Project not found");
    }
    const session = await findProjectPreviewSession(ctx.db, project._id);
    if (!session) return null;
    await ctx.db.patch(project._id, { previewStopped: true });
    await requestSessionSandboxStop(ctx, session._id);
    return null;
  },
});

/**
 * A signed preview URL for the signed-in user, or null while the preview has
 * no sandbox or no dev port. Opening it starts the dev server.
 */
export const getPreviewUrl = action({
  args: { projectId: v.id("projects") },
  returns: v.union(v.null(), v.object({ url: v.string(), ready: v.boolean() })),
  handler: async (
    ctx,
    args,
  ): Promise<{ url: string; ready: boolean } | null> => {
    const identity = await ctx.auth.getUserIdentity();
    if (!identity) throw new Error("Not authenticated");
    const view: ProjectPreviewView | null = await ctx.runQuery(
      api.projects.getPreview,
      { projectId: args.projectId },
    );
    const sandbox = view?.sandbox;
    if (!sandbox?.sandboxId || sandbox.devPort === null) return null;
    const preview = await ctx.runAction(
      internal.sandbox.previewUrlForAuthorizedSandbox,
      {
        sandboxId: sandbox.sandboxId,
        port: sandbox.devPort,
        repoId: sandbox.repoId,
        clerkUserId: identity.subject,
      },
    );
    return { url: preview.url, ready: preview.ready };
  },
});

export const coordinatorPreview = internalQuery({
  args: { projectId: v.string() },
  returns: v.union(projectPreviewViewValidator, v.null()),
  handler: async (ctx, args) => {
    const projectId = ctx.db.normalizeId("projects", args.projectId);
    const project = projectId ? await ctx.db.get(projectId) : null;
    return project ? await previewView(ctx.db, project) : null;
  },
});

export const startPreviewForCoordinator = internalMutation({
  args: { projectId: v.string() },
  returns: v.null(),
  handler: async (ctx, args) => {
    const projectId = ctx.db.normalizeId("projects", args.projectId);
    const project = projectId ? await ctx.db.get(projectId) : null;
    if (!project) throw new Error("Project not found");
    await startProjectPreview(ctx, project);
    return null;
  },
});

export const restartPreviewForCoordinator = internalMutation({
  args: { projectId: v.string() },
  returns: v.union(v.literal("scheduled"), v.literal("not_running")),
  handler: async (ctx, args) => {
    const projectId = ctx.db.normalizeId("projects", args.projectId);
    return projectId
      ? await requestProjectPreviewSync(ctx, projectId, { mode: "restart" })
      : "not_running";
  },
});
