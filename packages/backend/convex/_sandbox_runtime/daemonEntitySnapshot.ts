import { READ_PAGE_SIZE, pagedReader, readAllPages } from "../_shared/readLimits";
import { v } from "convex/values";
import {
  internalMutation,
  internalQuery,
  type MutationCtx,
} from "../_generated/server";
import { pendingTurnValidator } from "../_validators/tableFields";
import { DAEMON_CLAIM_PAUSE_MS } from "../_chat/daemonClaimPause";
import { openTurnWorkflowId } from "../_chat/turnProjection";

const emptyDaemonEntitySnapshot = {
  pendingTurn: undefined,
  activeWorkflow: undefined,
  syntheticTurnMessageId: undefined,
};

const DAEMON_LAUNCH_LEASE_MS = 30_000;

/** Takes the lease on `entityId` unless someone holds it. */
export async function claimLease(
  ctx: MutationCtx,
  args: { entityId: string; ttlMs: number },
): Promise<boolean> {
  const now = Date.now();
  const expiresAt = now + args.ttlMs;
  const existing = await ctx.db
    .query("daemonLaunchLeases")
    .withIndex("by_entity", (q) => q.eq("entityId", args.entityId))
    .unique();
  if (existing && existing.expiresAt > now) return false;
  if (existing) {
    await ctx.db.patch(existing._id, { expiresAt });
  } else {
    await ctx.db.insert("daemonLaunchLeases", {
      entityId: args.entityId,
      expiresAt,
    });
  }
  return true;
}

export const claimDaemonLaunchLease = internalMutation({
  args: { entityId: v.string(), ttlMs: v.optional(v.number()) },
  returns: v.boolean(),
  handler: async (ctx, args) =>
    await claimLease(ctx, {
      entityId: args.entityId,
      ttlMs: args.ttlMs ?? DAEMON_LAUNCH_LEASE_MS,
    }),
});

export const releaseDaemonLaunchLease = internalMutation({
  args: { entityId: v.string() },
  returns: v.null(),
  handler: async (ctx, args) => {
    const existing = await ctx.db
      .query("daemonLaunchLeases")
      .withIndex("by_entity", (q) => q.eq("entityId", args.entityId))
      .unique();
    if (existing) await ctx.db.delete(existing._id);
    return null;
  },
});

export const setDaemonClaimPause = internalMutation({
  args: {
    entityTable: v.union(v.literal("sessionChats"), v.literal("sessions")),
    entityId: v.string(),
    paused: v.boolean(),
  },
  returns: v.null(),
  handler: async (ctx, args) => {
    const claimPausedUntil = args.paused
      ? Date.now() + DAEMON_CLAIM_PAUSE_MS
      : undefined;
    if (args.entityTable === "sessionChats") {
      const id = ctx.db.normalizeId("sessionChats", args.entityId);
      if (!id) return null;
      if (!(await ctx.db.get(id))) return null;
      await ctx.db.patch(id, { claimPausedUntil });
      return null;
    }
    const id = ctx.db.normalizeId("sessions", args.entityId);
    if (!id) return null;
    if (!(await ctx.db.get(id))) return null;
    await ctx.db.patch(id, { claimPausedUntil });
    return null;
  },
});

export const readDaemonEntitySnapshot = internalQuery({
  args: {
    entityTable: v.union(v.literal("sessionChats"), v.literal("sessions")),
    entityId: v.string(),
  },
  returns: v.object({
    pendingTurn: pendingTurnValidator,
    activeWorkflow: v.optional(v.string()),
    syntheticTurnMessageId: v.optional(v.id("messages")),
  }),
  handler: async (ctx, args) => {
    if (args.entityTable === "sessionChats") {
      const id = ctx.db.normalizeId("sessionChats", args.entityId);
      if (!id) return emptyDaemonEntitySnapshot;
      const doc = await ctx.db.get(id);
      if (!doc) return emptyDaemonEntitySnapshot;
      return {
        pendingTurn: doc.pendingTurn,
        activeWorkflow: await openTurnWorkflowId(ctx, id),
        syntheticTurnMessageId: doc.syntheticTurnMessageId,
      };
    }
    const id = ctx.db.normalizeId("sessions", args.entityId);
    if (!id) return emptyDaemonEntitySnapshot;
    const doc = await ctx.db.get(id);
    if (!doc) return emptyDaemonEntitySnapshot;
    return {
      pendingTurn: doc.pendingTurn,
      activeWorkflow: await openTurnWorkflowId(ctx, id),
      syntheticTurnMessageId: doc.syntheticTurnMessageId,
    };
  },
});

/**
 * True once the entity's sandbox is stopping/closed (or the entity is gone).
 * Background work that can outlive a Stop (prewarm waits up to a lease window)
 * polls this before any exec, because a Vercel exec lazily resumes a stopped
 * VM and would leave it running, unseen by the idle sweep.
 */
export const isEntitySandboxStopRequested = internalQuery({
  args: {
    entityTable: v.union(v.literal("sessionChats"), v.literal("sessions")),
    entityId: v.string(),
  },
  returns: v.boolean(),
  handler: async (ctx, args) => {
    const isStopped = (status: string | undefined) =>
      status === "stopping" || status === "closed";
    if (args.entityTable === "sessionChats") {
      const chatId = ctx.db.normalizeId("sessionChats", args.entityId);
      const chat = chatId ? await ctx.db.get(chatId) : null;
      if (!chat) return true;
      const session = await ctx.db.get(chat.sessionId);
      return !session || isStopped(session.status);
    }
    const id = ctx.db.normalizeId("sessions", args.entityId);
    const doc = id ? await ctx.db.get(id) : null;
    return !doc || isStopped(doc.status);
  },
});

const activeSandboxEntityValidator = v.object({
  entityTable: v.literal("sessions"),
  entityId: v.string(),
  sandboxId: v.string(),
  repoId: v.id("githubRepos"),
});

export const listActiveSandboxEntities = internalQuery({
  args: {},
  returns: v.array(activeSandboxEntityValidator),
  handler: async (ctx) => {
    const sessions = await readAllPages((cursor) =>
      pagedReader(ctx.db)
        .query("sessions")
        .withIndex("by_status", (q) => q.eq("status", "active"))
        .paginate({ cursor, numItems: READ_PAGE_SIZE }),
    );
    return sessions.flatMap((s) =>
      typeof s.sandboxId === "string"
        ? [
            {
              entityTable: "sessions" as const,
              entityId: String(s._id),
              sandboxId: s.sandboxId,
              repoId: s.repoId,
            },
          ]
        : [],
    );
  },
});

export const reconcileStoppedSandboxStatus = internalMutation({
  args: {
    entityTable: v.union(v.literal("sessionChats"), v.literal("sessions")),
    entityId: v.string(),
    sandboxId: v.string(),
  },
  returns: v.null(),
  handler: async (ctx, args) => {
    const chatId =
      args.entityTable === "sessionChats"
        ? ctx.db.normalizeId("sessionChats", args.entityId)
        : null;
    const chat = chatId ? await ctx.db.get(chatId) : null;
    const id =
      args.entityTable === "sessionChats"
        ? (chat?.sessionId ?? null)
        : ctx.db.normalizeId("sessions", args.entityId);
    if (!id) return null;
    const doc = await ctx.db.get(id);
    if (!doc) return null;
    if (doc.sandboxId !== args.sandboxId) {
      return null;
    }
    if (doc.status !== "active") return null;
    await ctx.db.patch(id, { status: "closed", updatedAt: Date.now() });
    console.log(
      `[sandbox] reconcileStoppedSandboxStatus: sessions ${id} active → closed (sandbox ${args.sandboxId} not running)`,
    );
    return null;
  },
});
