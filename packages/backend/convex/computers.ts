import { v } from "convex/values";
import type { GenericDatabaseReader } from "convex/server";
import { COMPUTER_OFFLINE_MS, hashComputerToken } from "@eva/shared/computerProtocol";
import { internalMutation, internalQuery, mutation, query } from "./_generated/server";
import type { MutationCtx } from "./_generated/server";
import type { DataModel, Doc, Id } from "./_generated/dataModel";
import { authMutation, authQuery } from "./functions";
import { computerFields } from "./_validators/tableFields";
import { getOwnComputer } from "./_computers/access";
import { findMainChat } from "./_sessionChats/helpers";
import { isSessionArchived } from "./_sessions/archive";
import { requestSessionSandboxStart } from "./_sessions/sandbox";
import { computerIdOf } from "./_sandbox/sandboxRef";
import { COMPUTER_RUNNER_VERSION } from "./_computers/runnerVersion.generated";

const MAX_CHATS_TO_START = 50;
const COMMAND_KEEP_MS = 60 * 60_000;

async function byToken(
  db: GenericDatabaseReader<DataModel>,
  token: string,
): Promise<Doc<"computers"> | null> {
  const tokenHash = await hashComputerToken(token);
  return await db
    .query("computers")
    .withIndex("by_token_hash", (q) => q.eq("tokenHash", tokenHash))
    .unique();
}

async function deleteCommand(
  ctx: MutationCtx,
  command: Doc<"computerCommands">,
): Promise<void> {
  if (command.state.kind === "answeredInFile") {
    await ctx.storage.delete(command.state.file);
  }
  await ctx.db.delete(command._id);
}

/** The signed-in person's own computers. Nobody else can see them. */
export const list = authQuery({
  args: {},
  returns: v.array(
    v.object({
      _id: v.id("computers"),
      name: v.string(),
      system: computerFields.system,
      setup: computerFields.setup,
      lastSeenAt: v.optional(v.number()),
      createdAt: v.number(),
    }),
  ),
  handler: async (ctx) => {
    const rows = await ctx.db
      .query("computers")
      .withIndex("by_user", (q) => q.eq("userId", ctx.userId))
      .take(100);
    return rows.map(({ _id, name, system, setup, lastSeenAt, createdAt }) => ({
      _id,
      name,
      system,
      setup,
      lastSeenAt,
      createdAt,
    }));
  },
});

/** Whether a sandbox runs on one of the caller's own computers. */
export const ownsSandbox = authQuery({
  args: { sandboxId: v.string() },
  returns: v.boolean(),
  handler: async (ctx, { sandboxId }) => {
    const computerId = ctx.db.normalizeId("computers", computerIdOf(sandboxId));
    const computer = computerId ? await ctx.db.get(computerId) : null;
    return computer?.userId === ctx.userId;
  },
});

export const rename = authMutation({
  args: { computerId: v.id("computers"), name: v.string() },
  returns: v.null(),
  handler: async (ctx, { computerId, name }) => {
    await getOwnComputer(ctx.db, computerId, ctx.userId);
    const trimmed = name.trim().slice(0, 60);
    if (trimmed) await ctx.db.patch(computerId, { name: trimmed });
    return null;
  },
});

/** Ends the computer's access at once: its token stops working. */
export const remove = authMutation({
  args: { computerId: v.id("computers") },
  returns: v.null(),
  handler: async (ctx, { computerId }) => {
    await getOwnComputer(ctx.db, computerId, ctx.userId);
    const commands = await ctx.db
      .query("computerCommands")
      .withIndex("by_computer_and_state", (q) => q.eq("computerId", computerId))
      .take(500);
    for (const command of commands) await deleteCommand(ctx, command);
    await ctx.db.delete(computerId);
    return null;
  },
});

export const insertLinked = internalMutation({
  args: {
    userId: v.id("users"),
    name: v.string(),
    tokenHash: v.string(),
    sealedToken: v.string(),
  },
  returns: v.id("computers"),
  handler: async (ctx, args) =>
    await ctx.db.insert("computers", { ...args, createdAt: Date.now() }),
});

/** The runner's subscription. Null tells it that its access has ended. */
export const inbox = query({
  args: { token: v.string() },
  returns: v.union(
    v.object({
      version: v.string(),
      commands: v.array(
        v.object({ id: v.id("computerCommands"), request: v.bytes() }),
      ),
    }),
    v.null(),
  ),
  handler: async (ctx, { token }) => {
    const computer = await byToken(ctx.db, token);
    if (!computer) return null;
    const waiting = await ctx.db
      .query("computerCommands")
      .withIndex("by_computer_and_state", (q) =>
        q.eq("computerId", computer._id).eq("state.kind", "waiting"),
      )
      .take(8);
    return {
      version: COMPUTER_RUNNER_VERSION,
      commands: waiting.map(({ _id, request }) => ({ id: _id, request })),
    };
  },
});

async function commandOf(
  ctx: MutationCtx,
  token: string,
  id: Id<"computerCommands">,
): Promise<Doc<"computerCommands"> | null> {
  const [computer, command] = await Promise.all([
    byToken(ctx.db, token),
    ctx.db.get(id),
  ]);
  return computer && command?.computerId === computer._id ? command : null;
}

/** True once per command, so a restarted runner never runs one again. */
export const claim = mutation({
  args: { token: v.string(), id: v.id("computerCommands") },
  returns: v.boolean(),
  handler: async (ctx, { token, id }) => {
    const command = await commandOf(ctx, token, id);
    if (command?.state.kind !== "waiting") return false;
    await ctx.db.patch(id, { state: { kind: "running" } });
    return true;
  },
});

export const uploadUrl = mutation({
  args: { token: v.string() },
  returns: v.string(),
  handler: async (ctx, { token }) => {
    if (!(await byToken(ctx.db, token))) throw new Error("Unknown computer");
    return await ctx.storage.generateUploadUrl();
  },
});

export const answer = mutation({
  args: {
    token: v.string(),
    id: v.id("computerCommands"),
    reply: v.union(
      v.object({ kind: v.literal("answered"), reply: v.bytes() }),
      v.object({ kind: v.literal("answeredInFile"), file: v.id("_storage") }),
    ),
  },
  returns: v.null(),
  handler: async (ctx, { token, id, reply }) => {
    const command = await commandOf(ctx, token, id);
    if (command?.state.kind === "running") {
      await ctx.db.patch(id, { state: reply });
    } else if (reply.kind === "answeredInFile") {
      await ctx.storage.delete(reply.file);
    }
    return null;
  },
});

/**
 * The runner's sign of life. When the computer comes back, its chats that could
 * not start and still hold a message start now.
 */
export const heartbeat = mutation({
  args: {
    token: v.string(),
    system: computerFields.system,
    setup: computerFields.setup,
  },
  returns: v.null(),
  handler: async (ctx, { token, ...report }) => {
    const computer = await byToken(ctx.db, token);
    if (!computer) return null;
    const wasUsable =
      computer.setup?.kind === "ready" &&
      Date.now() - (computer.lastSeenAt ?? 0) <= COMPUTER_OFFLINE_MS;
    await ctx.db.patch(computer._id, { ...report, lastSeenAt: Date.now() });
    if (!wasUsable && report.setup?.kind === "ready") {
      await startWaitingChats(ctx, computer._id);
    }
    return null;
  },
});

async function startWaitingChats(
  ctx: MutationCtx,
  computerId: Id<"computers">,
): Promise<void> {
  const closed = await ctx.db
    .query("sessions")
    .withIndex("by_computer_and_status", (q) =>
      q.eq("computerId", computerId).eq("status", "closed"),
    )
    .order("desc")
    .take(MAX_CHATS_TO_START);
  await Promise.all(
    closed.map(async (session) => {
      if (session.sandboxError === undefined || isSessionArchived(session)) return;
      const chat = await findMainChat(ctx.db, session._id);
      const queued =
        chat &&
        (await ctx.db
          .query("queuedMessages")
          .withIndex("by_parent_and_order", (q) => q.eq("parentId", chat._id))
          .first());
      if (queued) await requestSessionSandboxStart(ctx, session);
    }),
  );
}

export const getForTransport = internalQuery({
  args: { id: v.string() },
  returns: v.union(
    v.object({
      computerId: v.id("computers"),
      name: v.string(),
      sealedToken: v.string(),
      setup: computerFields.setup,
      lastSeenAt: v.optional(v.number()),
    }),
    v.null(),
  ),
  handler: async (ctx, { id }) => {
    const computerId = ctx.db.normalizeId("computers", id);
    const computer = computerId && (await ctx.db.get(computerId));
    if (!computer) return null;
    const { _id, name, sealedToken, setup, lastSeenAt } = computer;
    return { computerId: _id, name, sealedToken, setup, lastSeenAt };
  },
});

export const enqueue = internalMutation({
  args: { computerId: v.id("computers"), request: v.bytes() },
  returns: v.id("computerCommands"),
  handler: async (ctx, args) =>
    await ctx.db.insert("computerCommands", {
      ...args,
      createdAt: Date.now(),
      state: { kind: "waiting" },
    }),
});

export const commandState = internalQuery({
  args: { id: v.id("computerCommands") },
  returns: v.union(
    v.object({ kind: v.literal("waiting") }),
    v.object({ kind: v.literal("running") }),
    v.object({ kind: v.literal("answered"), reply: v.bytes() }),
    v.object({ kind: v.literal("answeredInFile"), file: v.id("_storage") }),
    v.null(),
  ),
  handler: async (ctx, { id }) => (await ctx.db.get(id))?.state ?? null,
});

export const discard = internalMutation({
  args: { id: v.id("computerCommands") },
  returns: v.null(),
  handler: async (ctx, { id }) => {
    const command = await ctx.db.get(id);
    if (command) await deleteCommand(ctx, command);
    return null;
  },
});

/** Removes commands whose sender died before it read the answer. */
export const expireCommands = internalMutation({
  args: {},
  returns: v.null(),
  handler: async (ctx) => {
    const old = await ctx.db
      .query("computerCommands")
      .withIndex("by_created", (q) =>
        q.lt("createdAt", Date.now() - COMMAND_KEEP_MS),
      )
      .take(200);
    for (const command of old) await deleteCommand(ctx, command);
    return null;
  },
});
