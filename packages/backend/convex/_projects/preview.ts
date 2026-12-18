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
import { findProjectPreviewSession, findWorkSession } from "../_sessions/owner";
import { resolveSessionBaseBranch } from "../_sessions/baseBranch";
import {
  requestSessionSandboxStart,
  requestSessionSandboxStop,
} from "../_sessions/sandbox";
import { projectRetiresSession } from "../_sessions/ownedSession";
import type { projectPreviewSyncModeValidator } from "../_validators/tableFields";
import { requestCoordinatorWake } from "./coordinatorWake";
import { LIST_LIMIT } from "../_shared/readLimits";
import { hasOpenReplyTurn } from "../_agentTasks/taskRunStatus";

type PreviewSyncMode = Infer<typeof projectPreviewSyncModeValidator>;

const SYNC_DEADLINE_PAST_ACTION_LIMIT_MS = 15 * 60_000;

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

/**
 * The preview for the UI and the coordinator tools. `sandbox` names the
 * sandbox to build a preview URL for (`sandbox.getPreviewUrl`, or
 * `projects.getPreviewUrl` here); null until the preview first started.
 */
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
    owner: { kind: "projectPreview", projectId: project._id },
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

/**
 * Asks the running preview to sync: `pull` fetches the branch and restarts
 * the background commands when the commit moved; `restart` relaunches them
 * as they are. A paused or starting preview is left alone (every start ends
 * in a sync). A newer request supersedes an older one by `attempt`.
 */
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
  await ctx.db.patch(projectId, {
    preview: {
      kind: "syncing",
      attempt,
      startedAt: Date.now(),
      ...(request.commit !== undefined ? { commit: request.commit } : {}),
    },
  });
  await ctx.scheduler.runAfter(
    0,
    internal._projects.previewSync.syncProjectPreview,
    {
      projectId,
      attempt,
      mode: request.mode,
      sessionId: session._id,
      sandboxId: session.sandboxId,
      repoId: session.repoId,
      branch: resolveProjectBranchName(projectId, project),
    },
  );
  await ctx.scheduler.runAfter(
    SYNC_DEADLINE_PAST_ACTION_LIMIT_MS,
    internal._projects.preview.expirePreviewSync,
    { projectId, attempt },
  );
  return "scheduled";
}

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
    text: `The project preview failed on ${commit}. Last log lines:\n${logTail}\nRead more with get_project_preview_logs. Fix it with run_project_preview_command (for example a migration) or restart_project_preview, or start a task for a code fix.`,
  });
}

/**
 * A late start step failed on the preview while its sandbox stays up
 * (`sessions.sandboxStartupWarning`): startup commands, or a Convex backend
 * that never became ready. It supersedes a sync still in flight.
 */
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

/** True while `attempt` is the newest sync: an older one stops before it restarts anything. */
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

/** The sync learnt the commit it runs. */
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

/** Records a sync's outcome, unless a newer sync took over. */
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
    const tasks = await ctx.db
      .query("agentTasks")
      .withIndex("by_project_archive_pr", (q) =>
        q.eq("projectId", args.projectId).eq("archivedAt", undefined),
      )
      .take(LIST_LIMIT);
    for (const task of tasks) {
      const session = await findWorkSession(ctx.db, { kind: "task", task });
      if (session && (await hasOpenReplyTurn(ctx.db, session._id))) return true;
    }
    return false;
  },
});

/** Starts the project's preview (the UI's Start), or leaves a running one alone. */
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

/** The coordinator tools' view of their own project's preview. */
export const coordinatorPreview = internalQuery({
  args: { projectId: v.string() },
  returns: v.union(projectPreviewViewValidator, v.null()),
  handler: async (ctx, args) => {
    const projectId = ctx.db.normalizeId("projects", args.projectId);
    const project = projectId ? await ctx.db.get(projectId) : null;
    return project ? await previewView(ctx.db, project) : null;
  },
});

/** `start_project_preview`: starts the coordinator's own project's preview. */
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

/** `restart_project_preview`: relaunches the running preview's background commands. */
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
