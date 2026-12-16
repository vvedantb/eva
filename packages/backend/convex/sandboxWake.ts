import { v, type Infer } from "convex/values";
import { api, internal } from "./_generated/api";
import type { Id } from "./_generated/dataModel";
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
import { chatEntityKindValidator } from "./_validators/enums";
import { awaitSandboxActive } from "./mcp/orchestratorDelivery";
import { sleep } from "./_shared/async";
import {
  findOwnedSession,
  ownedSessionOwnerValidator,
  workSessionOwner,
  type OwnedSessionOwner,
} from "./_sessions/owner";
import { loadOwnerEntityWithAccess } from "./_sessions/queries";

const wakeTargetValidator = v.union(
  v.object({ kind: v.literal("session"), id: v.id("sessions") }),
  v.object({ kind: v.literal("owner"), owner: ownedSessionOwnerValidator }),
);

type WakeTarget = Infer<typeof wakeTargetValidator>;

async function resolveWakeTarget(
  ctx: QueryCtx,
  kind: "session" | "task" | "project",
  id: string,
): Promise<WakeTarget | null> {
  if (kind === "session") {
    const normalized = ctx.db.normalizeId("sessions", id);
    return normalized ? { kind, id: normalized } : null;
  }
  if (kind === "task") {
    const normalized = ctx.db.normalizeId("agentTasks", id);
    const task = normalized ? await ctx.db.get(normalized) : null;
    if (!task) return null;
    return await wakeOwnerTarget(ctx, workSessionOwner(task));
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

export const resolveTarget = internalQuery({
  args: { kind: chatEntityKindValidator, id: v.string() },
  returns: v.union(wakeTargetValidator, v.null()),
  handler: async (ctx, args) =>
    await resolveWakeTarget(ctx, args.kind, args.id),
});

/**
 * What the wake page needs to show progress and hand off: status, the sandbox
 * to poll for readiness and the dev port. Null when the id is malformed, the
 * entity is gone, or the caller may not see it. A task or project without a
 * session yet reads as closed.
 */
export const getWakeTarget = authQuery({
  args: { kind: chatEntityKindValidator, id: v.string() },
  returns: v.union(
    v.object({
      status: v.string(),
      sandboxId: v.optional(v.string()),
      repoId: v.id("githubRepos"),
      devPort: v.optional(v.number()),
      title: v.string(),
      previewOrigin: v.optional(v.string()),
    }),
    v.null(),
  ),
  handler: async (ctx, args) => {
    const target = await resolveWakeTarget(ctx, args.kind, args.id);
    if (!target) return null;
    if (target.kind === "session") {
      const session = await ctx.db.get(target.id);
      if (!session) return null;
      const sandboxId = session.sandboxId;
      const [allowed, owner, cached] = await Promise.all([
        hasRepoAccess(ctx.db, session.repoId, ctx.userId),
        sandboxId ? findSandboxOwnerBySandboxId(ctx.db, sandboxId) : null,
        sandboxId && session.status === "active"
          ? ctx.db
              .query("previewOrigins")
              .withIndex("by_sandbox", (q) => q.eq("sandboxId", sandboxId))
              .unique()
          : null,
      ]);
      if (!allowed || (sandboxId && owner?.doc.repoId !== session.repoId))
        return null;
      return {
        previewOrigin:
          cached?.repoId === session.repoId && cached.expiresAt > Date.now()
            ? cached.origin
            : undefined,
        status: session.status,
        sandboxId: session.sandboxId,
        repoId: session.repoId,
        devPort: session.devPort,
        title: session.title,
      };
    }
    const entity = await loadOwnerEntityWithAccess(
      ctx.db,
      target.owner,
      ctx.userId,
    );
    if (!entity) return null;
    const doc = entity.kind === "task" ? entity.task : entity.project;
    if (!doc.repoId) return null;
    return { status: "closed", repoId: doc.repoId, title: doc.title };
  },
});

async function wakeSessionId(
  ctx: ActionCtx,
  target: WakeTarget,
): Promise<Id<"sessions">> {
  if (target.kind === "session") return target.id;
  const { sessionId } = await ctx.runMutation(api.sessions.ensureOwned, {
    owner: target.owner,
  });
  return sessionId;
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
  args: { kind: chatEntityKindValidator, id: v.string() },
  returns: v.object({ startRequested: v.boolean() }),
  handler: async (ctx, args): Promise<{ startRequested: boolean }> => {
    const identity = await ctx.auth.getUserIdentity();
    if (!identity) throw new Error("Not authenticated");
    const target: WakeTarget | null = await ctx.runQuery(
      internal.sandboxWake.resolveTarget,
      args,
    );
    if (!target) throw new Error("This preview link is not valid.");
    const sessionId = await wakeSessionId(ctx, target);
    let misses = 0;
    return await awaitSandboxActive({
      kind: "session",
      readStatus: () => readStatus(ctx, sessionId),
      start: async () => {
        await ctx.runMutation(api.sessions.startSandbox, { sessionId });
      },
      sleep: (delay) => sleep(Math.min(delay, 250 * 2 ** misses++)),
    });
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

/** Authorize an embedded app preview and locate its most recent provider origin. */
export const iframeAccess = authQuery({
  args: { sandboxId: v.string(), repoId: v.id("githubRepos") },
  returns: v.object({ origin: v.optional(v.string()), healDue: v.boolean() }),
  handler: async (ctx, { sandboxId, repoId }) => {
    const [allowed, owner, cached, stamp] = await Promise.all([
      hasRepoAccess(ctx.db, repoId, ctx.userId),
      findSandboxOwnerBySandboxId(ctx.db, sandboxId),
      ctx.db
        .query("previewOrigins")
        .withIndex("by_sandbox", (q) => q.eq("sandboxId", sandboxId))
        .unique(),
      ctx.db
        .query("sandboxHealStamps")
        .withIndex("by_sandbox", (q) => q.eq("sandboxId", sandboxId))
        .first(),
    ]);
    if (!allowed || owner?.doc.repoId !== repoId)
      throw new Error("Not authorized to access this sandbox");
    const now = Date.now();
    return {
      origin:
        owner.doc.status === "active" &&
        cached?.repoId === repoId &&
        cached.expiresAt > now
          ? cached.origin
          : undefined,
      healDue: !stamp || now - stamp.lastHealAt >= BG_HEAL_MIN_INTERVAL_MS,
    };
  },
});
