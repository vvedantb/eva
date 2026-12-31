import { compareValues, v } from "convex/values";
import type { GenericDatabaseReader } from "convex/server";
import {
  NEW_COMPUTER_NAME,
  COMPUTER_OFFLINE_MS,
  hashComputerToken,
  isComputerOffline,
} from "@eva/shared/computerProtocol";
import { internalMutation, internalQuery, mutation, query } from "./_generated/server";
import type { MutationCtx } from "./_generated/server";
import type { DataModel, Doc, Id } from "./_generated/dataModel";
import { entityHref } from "@eva/shared";
import { authMutation, authQuery, userCanAccessRepo } from "./functions";
import { repoDisplayLabel } from "./_githubRepos/helpers";
import {
  computerChoiceValidator,
  computerFields,
  computerInstallStepValidator,
} from "./_validators/tableFields";
import {
  chatCounts,
  chatsAwakeOn,
  closedChatsOn,
  computersOf,
  computerWithReport,
  finishedChatsOn,
  getOwnComputer,
  linkedComputers,
  withLatestReport,
} from "./_computers/access";
import { awaitsUpdate, connectorOf } from "./_computers/connector";
import { COMPUTER_RUNNER_VERSION } from "./_computers/runnerVersion.generated";
import { ensureOwnApp } from "./_computers/ownApp";
import { dropSnapshots, preparedRepoValidator, preparedRepos } from "./_computers/snapshots";
import { listSessionChats } from "./_sessionChats/helpers";
import { deleteSessionSandbox, isSessionArchived } from "./_sessions/archive";
import { requestSessionSandboxStart, requestSessionSandboxStop } from "./_sessions/sandbox";
import { hasOpenChatTurn } from "./_chat/turnProjection";
import { rejectSandboxCaller } from "./_auth/sandboxIdentity";
import { SANDBOX_DELETE_STAGGER_MS } from "./_sandbox/deleteGrace";
import { isEntityDeleted } from "./numId";
import { computerSandboxName } from "./_sandbox/sandboxRef";

const MAX_CHATS_TO_START = 50;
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

/** The signed-in person's own computers. Nobody else can see them. */
export const list = authQuery({
  args: {},
  returns: v.array(
    v.object({
      _id: v.id("computers"),
      name: v.string(),
      repoId: computerFields.repoId,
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
      awakeChats: v.number(),
      newChats: v.number(),
      createdAt: v.number(),
      repos: v.array(preparedRepoValidator),
    }),
  ),
  handler: async (ctx) => {
    const rows = await computersOf(ctx.db, ctx.userId);
    return await Promise.all(rows.map(async (computer) => {
      const { _id, name, repoId, system, setup, lastSeenAt, usage, createdAt } = computer;
      const [counts, repos] = await Promise.all([chatCounts(ctx, computer), preparedRepos(ctx, _id)]);
      return {
        _id,
        name,
        repoId,
        system,
        setup,
        lastSeenAt,
        usage,
        connector: connectorOf(computer),
        ...counts,
        createdAt,
        repos,
      };
    }));
  },
});

function chatRepoReader(db: GenericDatabaseReader<DataModel>, userId: Id<"users">) {
  const repos = new Map<Id<"githubRepos">, Promise<Doc<"githubRepos"> | null>>();
  return (repoId: Id<"githubRepos">) => {
    const cached = repos.get(repoId);
    if (cached) return cached;
    const pending = db.get(repoId).then(async repo =>
      repo && await userCanAccessRepo(db, repo, userId) ? repo : null,
    );
    repos.set(repoId, pending);
    return pending;
  };
}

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
    const computers = await linkedComputers(ctx.db, ctx.userId);
    const readRepo = chatRepoReader(ctx.db, ctx.userId);
    const perComputer = await Promise.all(
      computers.map(async ({ _id: computerId }) => {
        const sessions = await chatsAwakeOn(ctx, computerId);
        return await Promise.all(
          sessions.map(async ({ _id: sessionId, title, repoId, numId }) => {
            const [repo, working] = await Promise.all([
              readRepo(repoId),
              hasOpenChatTurn(ctx.db, sessionId),
            ]);
            if (!repo) return null;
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

/** The person's deleted and done chats whose files are still on one of their computers. */
export const finishedChats = authQuery({
  args: { computerId: v.id("computers") },
  returns: v.array(
    v.object({
      sessionId: v.id("sessions"),
      title: v.string(),
      repoLabel: v.string(),
      state: v.union(v.literal("deleted"), v.literal("done")),
    }),
  ),
  handler: async (ctx, { computerId }) => {
    const computer = await ctx.db.get(computerId);
    if (computer?.userId !== ctx.userId) return [];
    const sessions = await finishedChatsOn(ctx, computerId);
    const readRepo = chatRepoReader(ctx.db, ctx.userId);
    const shown = await Promise.all(
      sessions.map(async (session) => {
        const { _id: sessionId, title, repoId } = session;
        const repo = await readRepo(repoId);
        if (!repo) return null;
        const state = isEntityDeleted(session) ? ("deleted" as const) : ("done" as const);
        return { sessionId, title, repoLabel: repoDisplayLabel(repo), state };
      }),
    );
    return shown.filter((chat) => chat !== null);
  },
});

/**
 * Deletes the files of these finished chats at once, not 48 hours after their end. A
 * chat that the person opened again in the meantime keeps its files.
 */
export const freeSpace = authMutation({
  args: { computerId: v.id("computers"), sessionIds: v.array(v.id("sessions")) },
  returns: v.null(),
  handler: async (ctx, { computerId, sessionIds }) => {
    await rejectSandboxCaller(ctx);
    await getOwnComputer(ctx.db, computerId, ctx.userId);
    const finished = await finishedChatsOn(ctx, computerId);
    const chosen = finished.filter(({ _id }) => sessionIds.includes(_id));
    for (const [index, session] of chosen.entries()) {
      await deleteSessionSandbox(ctx, session, index * SANDBOX_DELETE_STAGGER_MS);
    }
    return null;
  },
});

/** Where the person's New dialog starts. Null means the cloud. */
export const defaultChoice = authQuery({
  args: {},
  returns: v.union(computerChoiceValidator, v.null()),
  handler: async (ctx) => (await ctx.db.get(ctx.userId))?.defaultComputerId ?? null,
});

export const setDefault = authMutation({
  args: { computerId: v.union(computerChoiceValidator, v.null()) },
  returns: v.null(),
  handler: async (ctx, { computerId }) => {
    if (computerId && computerId !== "any") await getOwnComputer(ctx.db, computerId, ctx.userId);
    await ctx.db.patch(ctx.userId, { defaultComputerId: computerId ?? undefined });
    return null;
  },
});

export const rename = authMutation({
  args: { computerId: v.id("computers"), name: v.string() },
  returns: v.null(),
  handler: async (ctx, { computerId, name }) => {
    const { repoId } = await getOwnComputer(ctx.db, computerId, ctx.userId);
    const trimmed = name.trim().slice(0, 60);
    if (!trimmed) return null;
    await ctx.db.patch(computerId, { name: trimmed });
    if (repoId) await ctx.db.patch(repoId, { label: trimmed });
    return null;
  },
});

async function unlinkAndTellConnector(ctx: MutationCtx, { _id, tokenHash, reportId }: Doc<"computers">): Promise<void> {
  await dropSnapshots(ctx, _id);
  if (reportId) await ctx.db.delete(reportId);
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

/**
 * The runner's subscription. Null means that Eva does not know the token. A runner looks
 * at the version only on news and when it is idle, so `askedAgainAt` is news at each
 * heartbeat until the update.
 */
export const inbox = query({
  args: { token: v.string() },
  returns: v.union(
    v.object({
      kind: v.literal("linked"),
      computerId: v.string(),
      version: v.string(),
      askedAgainAt: v.optional(v.number()),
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
      askedAgainAt: awaitsUpdate(computer) ? (await withLatestReport(ctx.db, computer)).lastSeenAt : undefined,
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
  handler: async (ctx, { token, usage, ...rest }) => {
    const linked = await byToken(ctx.db, token);
    if (!linked) return [];
    const computer = await withLatestReport(ctx.db, linked);
    const { connectorVersion, refusedVersion } = rest;
    const report = { ...rest, connectorVersion, refusedVersion };
    if (report.refusedVersion && report.refusedVersion !== computer.refusedVersion) {
      console.error(`[computers] ${computer._id} went back from connector version ${report.refusedVersion}`);
    }
    const lastSeenAt = Date.now();
    const wasOnline = !isComputerOffline(computer, lastSeenAt);
    const wasUsable = computer.setup?.kind === "ready" && wasOnline;
    if (computer.reportId) {
      await ctx.db.replace(computer.reportId, { usage, lastSeenAt });
      if (
        computer.connectorVersion !== connectorVersion ||
        computer.refusedVersion !== refusedVersion ||
        (report.setup && compareValues(report.setup, computer.setup) !== 0) ||
        (report.system && compareValues(report.system, computer.system) !== 0)
      ) {
        await ctx.db.patch(computer._id, report);
      }
    } else {
      const reportId = await ctx.db.insert("computerReports", { usage, lastSeenAt });
      await ctx.db.patch(computer._id, { ...report, reportId, lastSeenAt: undefined, usage: undefined });
    }
    if (report.setup?.kind === "ready") {
      if (report.system?.controllable === true) await ensureOwnApp(ctx, computer);
      if (!wasUsable) await startWaitingChats(ctx, computer._id);
    }
    return wasOnline ? [] : await closedSandboxesOn(ctx, computer._id);
  },
});

async function closedSandboxesOn(
  ctx: MutationCtx,
  computerId: Id<"computers">,
): Promise<string[]> {
  const closed = await closedChatsOn(ctx, computerId);
  return closed.flatMap(({ sandboxId }) =>
    sandboxId ? [computerSandboxName(sandboxId)] : [],
  );
}

async function startWaitingChats(
  ctx: MutationCtx,
  computerId: Id<"computers">,
): Promise<void> {
  const closed = await closedChatsOn(ctx, computerId);
  const failed = closed.filter(({ sandboxError }) => sandboxError !== undefined);
  await Promise.all(failed.slice(0, MAX_CHATS_TO_START).map((session) => startIfMessageWaits(ctx, session)));
}

async function startIfMessageWaits(ctx: MutationCtx, session: Doc<"sessions">): Promise<void> {
  if (session.sandboxError === undefined || isSessionArchived(session)) return;
  const chats = await listSessionChats(ctx.db, session._id);
  const waiting = await Promise.all(
    chats.map(({ _id }) =>
      ctx.db
        .query("queuedMessages")
        .withIndex("by_parent_and_order", (q) => q.eq("parentId", _id))
        .first(),
    ),
  );
  if (waiting.some((message) => message !== null)) await requestSessionSandboxStart(ctx, session);
}

/**
 * Starts a waiting chat after a break too short for the computer to count as offline.
 * After a longer one, the computer's next heartbeat does it.
 */
export const startAfterBreak = internalMutation({
  args: { sessionId: v.id("sessions") },
  returns: v.null(),
  handler: async (ctx, { sessionId }) => {
    const session = await ctx.db.get(sessionId);
    if (session?.status !== "closed" || session.computerId === undefined) return null;
    const computer = await computerWithReport(ctx.db, session.computerId);
    if (computer?.setup?.kind !== "ready" || isComputerOffline(computer, Date.now())) return null;
    await startIfMessageWaits(ctx, session);
    return null;
  },
});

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
    const computer = computerId && (await computerWithReport(ctx.db, computerId));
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
      if (!computer.reportId && lastSeenAt === undefined && createdAt < Date.now() - UNUSED_COMPUTER_KEEP_MS) {
        await unlinkAndTellConnector(ctx, computer);
      }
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
    const now = Date.now();
    const [expired, legacy] = await Promise.all([
      ctx.db.query("computerReports")
        .withIndex("by_last_seen", q => q.lt("lastSeenAt", now - COMPUTER_OFFLINE_MS))
        .take(MAX_COMPUTERS),
      ctx.db.query("computers")
        .withIndex("by_report", q => q.eq("reportId", undefined))
        .take(MAX_COMPUTERS),
    ]);
    const reported = await Promise.all(expired.map(report =>
      ctx.db.query("computers").withIndex("by_report", q => q.eq("reportId", report._id)).unique(),
    ));
    const offline = [...reported.filter(row => row !== null), ...legacy.filter(row => isComputerOffline(row, now))];
    const chats = await Promise.all(offline.map(({ _id }) => chatsAwakeOn(ctx, _id)));
    for (const { _id, status } of chats.flat()) {
      if (status === "active" && !(await hasOpenChatTurn(ctx.db, _id))) {
        await requestSessionSandboxStop(ctx, _id);
      }
    }
    return null;
  },
});
