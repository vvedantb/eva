import { v } from "convex/values";
import type { GenericDatabaseReader } from "convex/server";
import {
  COMPUTER_OFFLINE_MS,
  NEW_COMPUTER_NAME,
  hashComputerToken,
} from "@eva/shared/computerProtocol";
import { internal } from "./_generated/api";
import { internalMutation, internalQuery, mutation, query } from "./_generated/server";
import type { MutationCtx, QueryCtx } from "./_generated/server";
import type { DataModel, Doc, Id } from "./_generated/dataModel";
import { entityHref } from "@eva/shared";
import { authMutation, authQuery, hasRepoAccess } from "./functions";
import { repoDisplayLabel } from "./_githubRepos/helpers";
import { computerFields, computerInstallStepValidator } from "./_validators/tableFields";
import { getOwnComputer } from "./_computers/access";
import { findMainChat } from "./_sessionChats/helpers";
import { isSessionArchived } from "./_sessions/archive";
import { requestSessionSandboxStart, requestSessionSandboxStop } from "./_sessions/sandbox";
import { hasOpenChatTurn } from "./_chat/turnProjection";
import { computerIdOf, computerSandboxName } from "./_sandbox/sandboxRef";
import { COMPUTER_RUNNER_VERSION } from "./_computers/runnerVersion.generated";

const MAX_CHATS_TO_START = 50;
const MAX_CHATS_TO_STOP = 100;
const MAX_CHATS_TO_REST = 200;
const MAX_COMPUTERS = 500;
const COMMAND_KEEP_MS = 60 * 60_000;
const UNUSED_COMPUTER_KEEP_MS = 24 * 60 * 60_000;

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

async function computersOf(
  db: GenericDatabaseReader<DataModel>,
  userId: Id<"users">,
): Promise<Doc<"computers">[]> {
  return await db
    .query("computers")
    .withIndex("by_user", (q) => q.eq("userId", userId))
    .take(100);
}

function connectorOf({ connectorVersion: version, refusedVersion }: Doc<"computers">) {
  if (version === undefined) return undefined;
  if (version === COMPUTER_RUNNER_VERSION) return { version, update: "none" as const };
  const update = refusedVersion === COMPUTER_RUNNER_VERSION ? ("failed" as const) : ("waiting" as const);
  return { version, update };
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
      usage: computerFields.usage,
      connector: v.optional(
        v.object({
          version: v.string(),
          update: v.union(v.literal("none"), v.literal("waiting"), v.literal("failed")),
        }),
      ),
      isDefault: v.boolean(),
      createdAt: v.number(),
      folders: computerFields.folders,
    }),
  ),
  handler: async (ctx) => {
    const [rows, user] = await Promise.all([
      computersOf(ctx.db, ctx.userId),
      ctx.db.get(ctx.userId),
    ]);
    return rows.map((computer) => {
      const { _id, name, system, setup, lastSeenAt, usage, createdAt, folders } = computer;
      return {
        _id,
        name,
        system,
        setup,
        lastSeenAt,
        usage,
        connector: connectorOf(computer),
        isDefault: _id === user?.defaultComputerId,
        createdAt,
        folders,
      };
    });
  },
});

/** The awake chats on the signed-in person's own computers. */
export const awakeChats = authQuery({
  args: {},
  returns: v.array(
    v.object({
      computerId: v.id("computers"),
      sessionId: v.id("sessions"),
      title: v.string(),
      repoId: v.id("githubRepos"),
      repoLabel: v.string(),
      href: v.optional(v.string()),
      working: v.boolean(),
    }),
  ),
  handler: async (ctx) => {
    const computers = await computersOf(ctx.db, ctx.userId);
    const perComputer = await Promise.all(
      computers.map(async ({ _id: computerId }) => {
        const sessions = await chatsAwakeOn(ctx, computerId);
        return await Promise.all(
          sessions.map(async ({ _id: sessionId, title, repoId, numId }) => {
            const [repo, allowed, working] = await Promise.all([
              ctx.db.get(repoId),
              hasRepoAccess(ctx.db, repoId, ctx.userId),
              hasOpenChatTurn(ctx.db, sessionId),
            ]);
            if (!repo || !allowed) return null;
            return {
              computerId,
              sessionId,
              title,
              repoId,
              repoLabel: repoDisplayLabel(repo),
              href: numId === undefined ? undefined : entityHref("session", repo, numId),
              working,
            };
          }),
        );
      }),
    );
    return perComputer.flat().filter((chat) => chat !== null);
  },
});

/** The computer on which the person's New dialog starts. Null means the cloud. */
export const setDefault = authMutation({
  args: { computerId: v.union(v.id("computers"), v.null()) },
  returns: v.null(),
  handler: async (ctx, { computerId }) => {
    if (computerId) await getOwnComputer(ctx.db, computerId, ctx.userId);
    await ctx.db.patch(ctx.userId, { defaultComputerId: computerId ?? undefined });
    return null;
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

async function chatsAwakeOn(
  ctx: QueryCtx,
  computerId: Id<"computers">,
): Promise<Doc<"sessions">[]> {
  const perStatus = await Promise.all(
    (["active", "starting"] as const).map((status) =>
      ctx.db
        .query("sessions")
        .withIndex("by_computer_and_status", (q) =>
          q.eq("computerId", computerId).eq("status", status),
        )
        .take(MAX_CHATS_TO_STOP),
    ),
  );
  return perStatus.flat();
}

async function unlinkAndTellConnector(ctx: MutationCtx, { _id, tokenHash, tunnel }: Doc<"computers">): Promise<void> {
  if (tunnel) {
    const { accountId, tunnelId } = tunnel;
    await ctx.scheduler.runAfter(0, internal.computersNode.closeTunnel, {
      computerId: _id,
      tunnel: { accountId, tunnelId },
    });
  }
  await ctx.db.insert("removedComputers", { tokenHash, computerId: _id });
  await ctx.db.delete(_id);
}

/**
 * Ends the computer's access at once: its token stops working, and its chats
 * stop, which ends the Git and Eva access that their containers hold.
 */
export const remove = authMutation({
  args: { computerId: v.id("computers") },
  returns: v.null(),
  handler: async (ctx, { computerId }) => {
    const computer = await getOwnComputer(ctx.db, computerId, ctx.userId);
    const commands = await ctx.db
      .query("computerCommands")
      .withIndex("by_computer_and_state", (q) => q.eq("computerId", computerId))
      .take(500);
    for (const command of commands) await deleteCommand(ctx, command);
    for (const { _id } of await chatsAwakeOn(ctx, computerId)) {
      await requestSessionSandboxStop(ctx, _id);
    }
    await unlinkAndTellConnector(ctx, computer);
    return null;
  },
});

export const insertLinked = internalMutation({
  args: {
    userId: v.id("users"),
    tokenHash: v.string(),
    sealedToken: v.string(),
  },
  returns: v.id("computers"),
  handler: async (ctx, args) =>
    await ctx.db.insert("computers", {
      ...args,
      name: NEW_COMPUTER_NAME,
      createdAt: Date.now(),
    }),
});

export const isLinked = internalQuery({
  args: { token: v.string() },
  returns: v.boolean(),
  handler: async (ctx, { token }) => (await byToken(ctx.db, token)) !== null,
});

/**
 * A step of the set-up command. It also gives the computer its own name, unless
 * the person already chose one.
 */
export const reportInstall = internalMutation({
  args: {
    token: v.string(),
    name: v.string(),
    step: computerInstallStepValidator,
    problem: v.string(),
  },
  returns: v.null(),
  handler: async (ctx, { token, name, step, problem }) => {
    const computer = await byToken(ctx.db, token);
    if (!computer) return null;
    await ctx.db.patch(computer._id, {
      ...(computer.name === NEW_COMPUTER_NAME && name ? { name } : {}),
      setup: problem ? { kind: "failed", error: problem } : { kind: "installing", step, at: Date.now() },
    });
    return null;
  },
});

/** The runner's subscription. Null means that Eva does not know the token. */
export const inbox = query({
  args: { token: v.string() },
  returns: v.union(
    v.object({
      kind: v.literal("linked"),
      computerId: v.string(),
      version: v.string(),
      tunnel: v.optional(v.bytes()),
      commands: v.array(
        v.object({ id: v.id("computerCommands"), request: v.bytes() }),
      ),
    }),
    v.object({ kind: v.literal("removed"), computerId: v.string() }),
    v.null(),
  ),
  handler: async (ctx, { token }) => {
    const computer = await byToken(ctx.db, token);
    if (!computer) {
      const tokenHash = await hashComputerToken(token);
      const removed = await ctx.db
        .query("removedComputers")
        .withIndex("by_token_hash", (q) => q.eq("tokenHash", tokenHash))
        .first();
      return removed && { kind: "removed" as const, computerId: removed.computerId };
    }
    const waiting = await ctx.db
      .query("computerCommands")
      .withIndex("by_computer_and_state", (q) =>
        q.eq("computerId", computer._id).eq("state.kind", "waiting"),
      )
      .take(8);
    return {
      kind: "linked" as const,
      computerId: computer._id,
      version: COMPUTER_RUNNER_VERSION,
      tunnel: computer.tunnel?.sealedKey,
      commands: waiting.map(({ _id, request }) => ({ id: _id, request })),
    };
  },
});

async function commandOf(
  db: GenericDatabaseReader<DataModel>,
  token: string,
  rawId: string,
): Promise<Doc<"computerCommands"> | null> {
  const id = db.normalizeId("computerCommands", rawId);
  if (!id) return null;
  const [computer, command] = await Promise.all([byToken(db, token), db.get(id)]);
  return computer && command?.computerId === computer._id ? command : null;
}

/** True once per command, so a restarted runner never runs one again. */
export const claim = mutation({
  args: { token: v.string(), id: v.id("computerCommands") },
  returns: v.boolean(),
  handler: async (ctx, { token, id }) => {
    const command = await commandOf(ctx.db, token, id);
    if (command?.state.kind !== "waiting") return false;
    await ctx.db.patch(id, { state: { kind: "running" } });
    return true;
  },
});

export const answer = mutation({
  args: { token: v.string(), id: v.id("computerCommands"), reply: v.bytes() },
  returns: v.null(),
  handler: async (ctx, { token, id, reply }) => {
    const command = await commandOf(ctx.db, token, id);
    if (command?.state.kind === "running") {
      await ctx.db.patch(id, { state: { kind: "answered", reply } });
    }
    return null;
  },
});

const largeAnswerArgs = { token: v.string(), id: v.string() };

export const awaitsAnswer = internalQuery({
  args: largeAnswerArgs,
  returns: v.boolean(),
  handler: async (ctx, { token, id }) =>
    (await commandOf(ctx.db, token, id))?.state.kind === "running",
});

/** The HTTP route stored `file` itself, so no computer can name another file. */
export const answerInFile = internalMutation({
  args: { ...largeAnswerArgs, file: v.id("_storage") },
  returns: v.null(),
  handler: async (ctx, { token, id, file }) => {
    const command = await commandOf(ctx.db, token, id);
    if (command?.state.kind === "running") {
      await ctx.db.patch(command._id, { state: { kind: "answeredInFile", file } });
    } else {
      await ctx.storage.delete(file);
    }
    return null;
  },
});

/**
 * The runner's sign of life. When the computer comes back, its chats that could
 * not start and still hold a message start now. The answer names the sandboxes
 * of the chats that closed while it was away: the runner stops those.
 */
export const heartbeat = mutation({
  args: {
    token: v.string(),
    system: computerFields.system,
    setup: computerFields.setup,
    connectorVersion: computerFields.connectorVersion,
    usage: computerFields.usage,
    refusedVersion: computerFields.refusedVersion,
  },
  returns: v.array(v.string()),
  handler: async (ctx, { token, ...rest }) => {
    const computer = await byToken(ctx.db, token);
    if (!computer) return [];
    const { connectorVersion, usage, refusedVersion } = rest;
    const report = { ...rest, connectorVersion, usage, refusedVersion };
    if (report.refusedVersion && report.refusedVersion !== computer.refusedVersion) {
      console.error(`[computers] ${computer._id} went back from connector version ${report.refusedVersion}`);
    }
    const wasOnline = Date.now() - (computer.lastSeenAt ?? 0) <= COMPUTER_OFFLINE_MS;
    const wasUsable = computer.setup?.kind === "ready" && wasOnline;
    await ctx.db.patch(computer._id, { ...report, lastSeenAt: Date.now() });
    if (!wasUsable && report.setup?.kind === "ready") {
      await startWaitingChats(ctx, computer._id);
    }
    return wasOnline ? [] : await closedSandboxesOn(ctx, computer._id);
  },
});

async function closedSandboxesOn(
  ctx: MutationCtx,
  computerId: Id<"computers">,
): Promise<string[]> {
  const closed = await ctx.db
    .query("sessions")
    .withIndex("by_computer_and_status", (q) =>
      q.eq("computerId", computerId).eq("status", "closed"),
    )
    .order("desc")
    .take(MAX_CHATS_TO_REST);
  return closed.flatMap(({ sandboxId }) =>
    sandboxId ? [computerSandboxName(sandboxId)] : [],
  );
}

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

/**
 * Removes commands whose sender died before it read the answer, and computers
 * whose set-up never came to an end.
 */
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
    const computers = await ctx.db.query("computers").take(MAX_COMPUTERS);
    for (const computer of computers) {
      const { lastSeenAt, createdAt } = computer;
      if (lastSeenAt === undefined && createdAt < Date.now() - UNUSED_COMPUTER_KEEP_MS) await unlinkAndTellConnector(ctx, computer);
    }
    return null;
  },
});

/**
 * Puts idle chats to sleep on computers that went offline, so a new message
 * waits for the computer. A chat that works keeps its turn: the agent in the
 * container goes on through a short network break.
 */
export const closeOfflineChats = internalMutation({
  args: {},
  returns: v.null(),
  handler: async (ctx) => {
    const offlineSince = Date.now() - COMPUTER_OFFLINE_MS;
    const computers = await ctx.db.query("computers").take(MAX_COMPUTERS);
    const offline = computers.filter(({ lastSeenAt }) => (lastSeenAt ?? 0) < offlineSince);
    const chats = await Promise.all(offline.map(({ _id }) => chatsAwakeOn(ctx, _id)));
    for (const { _id, status } of chats.flat()) {
      if (status === "active" && !(await hasOpenChatTurn(ctx.db, _id))) {
        await requestSessionSandboxStop(ctx, _id);
      }
    }
    return null;
  },
});
