import { measureServer } from "./_measure";
import { v, type Infer } from "convex/values";
import { api, internal } from "./_generated/api";
import type { Doc, Id } from "./_generated/dataModel";
import {
  action,
  internalQuery,
  internalMutation,
  type ActionCtx,
  type QueryCtx,
} from "./_generated/server";
import { BG_HEAL_MIN_INTERVAL_MS } from "./sandboxHeal";
import { findSandboxOwnerBySandboxId } from "./_sandbox/owner";
import { authQuery, hasRepoAccess } from "./functions";
import type { PreviewWakeKind } from "@eva/shared/previewWake";
import { previewWakeKindValidator } from "./_validators/enums";
import { awaitSandboxActive } from "./mcp/orchestratorDelivery";
import { sleep } from "./_shared/async";
import {
  findOwnedSession,
  findProjectPreviewSession,
  ownedSessionOwnerValidator,
  type OwnedSessionOwner,
} from "./_sessions/owner";
import { sessionIdOfTask } from "./_sessions/record";
import { loadOwnerEntityWithAccess } from "./_sessions/queries";

const wakeTargetValidator = v.union(
  v.object({ kind: v.literal("session"), id: v.id("sessions") }),
  v.object({ kind: v.literal("owner"), owner: ownedSessionOwnerValidator }),
  v.object({ kind: v.literal("projectPreview"), projectId: v.id("projects") }),
);

type WakeTarget = Infer<typeof wakeTargetValidator>;

async function resolveWakeTarget(
  ctx: QueryCtx,
  kind: PreviewWakeKind,
  id: string,
): Promise<WakeTarget | null> {
  if (kind === "project-preview") {
    const projectId = ctx.db.normalizeId("projects", id);
    return projectId ? { kind: "projectPreview", projectId } : null;
  }
  if (kind === "session") {
    const normalized = ctx.db.normalizeId("sessions", id);
    return normalized ? { kind, id: normalized } : null;
  }
  if (kind === "task") {
    const taskId = ctx.db.normalizeId("agentTasks", id);
    const sessionId =
      ctx.db.normalizeId("sessions", id) ??
      (taskId ? await sessionIdOfTask(ctx.db, taskId) : undefined);
    return sessionId ? { kind: "session", id: sessionId } : null;
  }
  const normalized = ctx.db.normalizeId("projects", id);
  if (!normalized) return null;
  return await wakeOwnerTarget(ctx, { kind: "project", projectId: normalized });
}

async function wakeOwnerTarget(
  ctx: QueryCtx,
  owner: OwnedSessionOwner,
): Promise<WakeTarget> {
  const session = await findOwnedSession(ctx.db, owner);
  return session
    ? { kind: "session", id: session._id }
    : { kind: "owner", owner };
}

/** Old shape until tasksIntoSessions runs: a task id resolves to its session. */
export const resolveTarget = internalQuery({
  args: { kind: previewWakeKindValidator, id: v.string() },
  returns: v.union(wakeTargetValidator, v.null()),
  handler: async (ctx, args) =>
    await resolveWakeTarget(ctx, args.kind, args.id),
});

const wakeViewValidator = v.object({
  status: v.string(),
  sessionId: v.optional(v.id("sessions")),
  sandboxId: v.optional(v.string()),
  repoId: v.id("githubRepos"),
  devPort: v.optional(v.number()),
  title: v.string(),
  previewOrigin: v.optional(v.string()),
});
type WakeView = Infer<typeof wakeViewValidator>;

/**
 * What the wake page needs to show progress and hand off: status, the session
 * whose startup steps it shows, the sandbox to poll for readiness and the dev port. Null when the id is malformed, the
 * entity is gone, or the caller may not see it. A task, project or project
 * preview without a session yet reads as closed.
 * Old shape until tasksIntoSessions runs: a task id resolves to its session.
 */
export const getWakeTarget = authQuery({
  args: { kind: previewWakeKindValidator, id: v.string() },
  returns: v.union(wakeViewValidator, v.null()),
  handler: async (ctx, args): Promise<WakeView | null> => {
    const target = await resolveWakeTarget(ctx, args.kind, args.id);
    if (!target) return null;
    if (target.kind === "session") {
      const session = await ctx.db.get(target.id);
      return session ? await sessionWakeView(ctx, ctx.userId, session) : null;
    }
    if (target.kind === "projectPreview") {
      const project = await ctx.db.get(target.projectId);
      if (!project) return null;
      const session = await findProjectPreviewSession(ctx.db, project._id);
      if (session) return await sessionWakeView(ctx, ctx.userId, session);
      if (!(await hasRepoAccess(ctx.db, project.repoId, ctx.userId)))
        return null;
      return { status: "closed", repoId: project.repoId, title: project.title };
    }
    const entity = await loadOwnerEntityWithAccess(
      ctx.db,
      target.owner,
      ctx.userId,
    );
    if (!entity) return null;
    const doc = entity.kind === "work" ? entity.session : entity.project;
    return { status: "closed", repoId: doc.repoId, title: doc.title };
  },
});

async function sessionWakeView(
  ctx: Pick<QueryCtx, "db">,
  userId: Id<"users">,
  session: Doc<"sessions">,
): Promise<WakeView | null> {
  const access = await readPreviewAccess(
    ctx,
    userId,
    session.repoId,
    session.sandboxId,
  );
  if (!access) return null;
  return {
    previewOrigin: access.origin,
    status: session.status,
    sessionId: session._id,
    sandboxId: session.sandboxId,
    repoId: session.repoId,
    devPort: session.devPort,
    title: session.title,
  };
}

async function wakeSession(
  ctx: ActionCtx,
  target: WakeTarget,
): Promise<{ sessionId: Id<"sessions">; start: () => Promise<unknown> }> {
  if (target.kind === "projectPreview") {
    const start = () =>
      ctx.runMutation(api.projects.startPreview, {
        projectId: target.projectId,
      });
    const readView = () =>
      ctx.runQuery(api.projects.getPreview, { projectId: target.projectId });
    let view = await readView();
    if (view && !view.sandbox) {
      await start();
      view = await readView();
    }
    if (!view?.sandbox) throw new Error("You cannot access this preview.");
    return { sessionId: view.sandbox.sessionId, start };
  }
  const sessionId =
    target.kind === "session"
      ? target.id
      : (
          await ctx.runMutation(api.sessions.ensureOwned, {
            owner: target.owner,
          })
        ).sessionId;
  return {
    sessionId,
    start: () => ctx.runMutation(api.sessions.startSandbox, { sessionId }),
  };
}

async function readStatus(
  ctx: ActionCtx,
  sessionId: Id<"sessions">,
): Promise<string> {
  const session = await ctx.runQuery(api.sessions.get, { id: sessionId });
  if (!session) throw new Error("Session not found");
  return session.status;
}

/**
 * Brings the entity's sandbox to `active` (starting it if paused) and returns.
 * Shares `awaitSandboxActive` with the MCP `start_sandbox` tool, so a wake from
 * a saved link follows the Start button's path, including stop/start races.
 */
export const ensureEntitySandboxActive = action({
  args: { kind: previewWakeKindValidator, id: v.string() },
  returns: v.object({ startRequested: v.boolean() }),
  handler: async (ctx, args): Promise<{ startRequested: boolean }> => {
    const identity = await ctx.auth.getUserIdentity();
    if (!identity) throw new Error("Not authenticated");
    const target: WakeTarget | null = await ctx.runQuery(
      internal.sandboxWake.resolveTarget,
      args,
    );
    if (!target) throw new Error("This preview link is not valid.");
    const { sessionId, start } = await wakeSession(ctx, target);
    let misses = 0;
    const started = Date.now();
    const result = await awaitSandboxActive({
      kind: "session",
      readStatus: () => readStatus(ctx, sessionId),
      start: async () => {
        await start();
      },
      sleep: (delay) => sleep(Math.min(delay, 250 * 2 ** misses++)),
    });
    if (result.startRequested) await measureServer(ctx, "sandboxWake", started);
    return result;
  },
});

/** Stores only the provider-supplied app origin. Each use requires a fresh signed health check. */
export const rememberOrigin = internalMutation({
  args: {
    sandboxId: v.string(),
    repoId: v.id("githubRepos"),
    origin: v.string(),
  },
  returns: v.null(),
  handler: async (ctx, args) => {
    if (!/^https:\/\/[a-z0-9-]+\.vercel\.run$/.test(args.origin)) return null;
    const now = Date.now();
    const prior = await ctx.db
      .query("previewOrigins")
      .withIndex("by_sandbox", (q) => q.eq("sandboxId", args.sandboxId))
      .unique();
    const record = { ...args, expiresAt: now + 15 * 60_000 };
    if (prior) await ctx.db.replace(prior._id, record);
    else await ctx.db.insert("previewOrigins", record);
    const expired = await ctx.db
      .query("previewOrigins")
      .withIndex("by_expiry", (q) => q.lt("expiresAt", now))
      .take(5);
    for (const row of expired) await ctx.db.delete(row._id);
    return null;
  },
});

export const iframeAccess = authQuery({
  args: { sandboxId: v.string(), repoId: v.id("githubRepos") },
  returns: v.object({ origin: v.optional(v.string()), healDue: v.boolean() }),
  handler: async (ctx, { sandboxId, repoId }) => {
    const access = await readPreviewAccess(
      ctx,
      ctx.userId,
      repoId,
      sandboxId,
      true,
    );
    if (!access) throw new Error("Not authorized to access this sandbox");
    return access;
  },
});

async function readPreviewAccess(
  ctx: Pick<QueryCtx, "db">,
  userId: Id<"users">,
  repoId: Id<"githubRepos">,
  sandboxId: string | undefined,
  checkHeal = false,
) {
  const [allowed, owner, cached, stamp] = await Promise.all([
    hasRepoAccess(ctx.db, repoId, userId),
    sandboxId ? findSandboxOwnerBySandboxId(ctx.db, sandboxId) : null,
    sandboxId
      ? ctx.db
          .query("previewOrigins")
          .withIndex("by_sandbox", (q) => q.eq("sandboxId", sandboxId))
          .unique()
      : null,
    sandboxId && checkHeal
      ? ctx.db
          .query("sandboxHealStamps")
          .withIndex("by_sandbox", (q) => q.eq("sandboxId", sandboxId))
          .first()
      : null,
  ]);
  if (!allowed || (sandboxId !== undefined && owner?.doc.repoId !== repoId))
    return null;
  const now = Date.now();
  return {
    origin:
      owner?.doc.status === "active" &&
      cached?.repoId === repoId &&
      cached.expiresAt > now
        ? cached.origin
        : undefined,
    healDue:
      checkHeal &&
      (!stamp || now - stamp.lastHealAt >= BG_HEAL_MIN_INTERVAL_MS),
  };
}
