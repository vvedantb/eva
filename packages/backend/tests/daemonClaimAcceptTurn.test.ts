import { convexTest } from "convex-test";
import { describe, expect, test } from "bun:test";
import { api, internal } from "../convex/_generated/api";
import schema from "../convex/schema";
import { closeOpenTurn, openSessionChatTurn } from "../convex/_chat/turnStore";
import { TURN_RUNNING_LEASE_MS } from "../convex/_chat/turnLease";
import { modules } from "./_helpers/convexModules";
import { insertStandaloneSession } from "./_helpers/sessions";


const TIMEOUT_MS = 30_000;
const CLERK_ID = "clerk|daemon-poller";
const STRANGER_CLERK_ID = "clerk|stranger";
const MODEL = "claude:sonnet";
const PROMPT = "list the 38 task names";

test("a claim uses the current Clerk binding without reading the whole profile", async () => {
  const t = convexTest({ schema, modules, transactionLimits: { bytesRead: 999 } });
  const chatId = await t.run(async ({ db }) => {
    const userId = await db.insert("users", { clerkId: CLERK_ID, fullName: "x".repeat(1500) });
    const repoId = await db.insert("githubRepos", { owner: "eva", name: "claims", installationId: 1, connectedBy: userId });
    await db.insert("inboxScopes", { clerkId: CLERK_ID, userId, repoIds: [repoId], emails: [] });
    const sessionId = await insertStandaloneSession(db, { repoId, userId, title: "Test", status: "active" });
    return db.insert("sessionChats", { userId, repoId, sessionId });
  });
  const owner = t.withIdentity({ subject: CLERK_ID });
  expect((await owner.mutation(api.sessionWorkflow.claimPendingTurn, { chatId })).prompt).toBeNull();
}, TIMEOUT_MS);

test("idle polls stay below 1 KB with fifty agent reports", async () => {
  const t = convexTest({ schema, modules, transactionLimits: { bytesRead: 999 } });
  const chatId = await t.run(async ({ db }) => {
    const userId = await db.insert("users", { clerkId: CLERK_ID });
    const repoId = await db.insert("githubRepos", { owner: "eva", name: "agents", installationId: 1, connectedBy: userId });
    const sessionId = await insertStandaloneSession(db, { repoId, userId, title: "Test", status: "active" });
    return db.insert("sessionChats", { userId, repoId, sessionId });
  });
  const owner = t.withIdentity({ subject: CLERK_ID });
  await owner.mutation(api.sessionWorkflow.updateBackgroundAgents, {
    chatId, agents: Array.from({ length: 50 }, (_, i) => ({
      toolUseId: String(i), status: "done", startedAt: 1, settledAt: 2, description: "x".repeat(300),
    })),
  });
  expect((await owner.mutation(api.sessionWorkflow.claimPendingTurn, { chatId })).prompt).toBeNull();
}, TIMEOUT_MS);

test("moving an existing roster preserves reports, late updates and stop requests", async () => {
  const t = convexTest(schema, modules);
  const agents = Array.from({ length: 50 }, (_, i) => ({
    toolUseId: String(i), status: "done", startedAt: 1, settledAt: 2, description: "x".repeat(200),
  }));
  const { chatId, sessionId } = await t.run(async ({ db }) => {
    const userId = await db.insert("users", { clerkId: CLERK_ID });
    const repoId = await db.insert("githubRepos", { owner: "eva", name: "agents", installationId: 1, connectedBy: userId });
    const sessionId = await insertStandaloneSession(db, { repoId, userId, title: "Main", status: "active" });
    const chatId = await db.insert("sessionChats", { userId, repoId, sessionId, backgroundAgents: agents });
    return { chatId, sessionId };
  });
  const owner = t.withIdentity({ subject: CLERK_ID });
  const poll = () => owner.mutation(api.sessionWorkflow.claimPendingTurn, { chatId });
  await poll();
  expect((await t.run(({ db }) => db.get(chatId)))?.backgroundAgents).toBeUndefined();
  expect((await owner.query(api.sessionChats.get, { chatId }))?.backgroundAgents).toEqual(agents);
  await owner.mutation(api.sessionWorkflow.updateBackgroundAgents, {
    chatId, agents: ["0", "active"].map(toolUseId => ({ toolUseId, status: "running", startedAt: 1 })),
  });
  const roster = (await owner.query(api.sessionChats.resolveForSession, { sessionId }))?.backgroundAgents;
  expect(roster?.[0]?.status).toBe("done");
  expect(roster?.at(-1)?.status).toBe("running");
  await owner.mutation(api.sessionWorkflow.requestStopBackgroundAgent, { chatId, toolUseId: "active" });
  expect((await poll()).stopTaskToolUseIds).toEqual(["active"]);
  expect((await poll()).stopTaskToolUseIds).toEqual([]);
}, TIMEOUT_MS);

async function createStagedTurnFixture(daemonPrompt?: string) {
  const t = convexTest({ schema, modules, transactionLimits: true });
  const ids = await t.run(async (ctx) => {
    const userId = await ctx.db.insert("users", { clerkId: CLERK_ID });
    const repoId = await ctx.db.insert("githubRepos", {
      owner: "eva",
      name: "claim-accept-turn-test",
      installationId: 1,
    });
    const sessionId = await insertStandaloneSession(ctx.db, {
      repoId,
      userId,
      title: "Claim gate test",
      planContent: daemonPrompt ? "x".repeat(16_000) : undefined,
      status: "active",
    });
    const chatId = await ctx.db.insert("sessionChats", {
      sessionId,
      repoId,
      userId,
    });
    const placeholderMessageId = await ctx.db.insert("messages", {
      parentId: chatId,
      role: "assistant",
      content: "",
      timestamp: Date.now(),
    });
    const turnId = await openSessionChatTurn(ctx, {
      chatId,
      sessionId,
      streamingEntityId: String(chatId),
      placeholderMessageId,
      prompt: daemonPrompt ?? PROMPT,
      daemonPrompt,
      model: MODEL,
      repoId,
    });
    await ctx.db.patch(chatId, {
      pendingTurn: {
        prompt: daemonPrompt === undefined ? PROMPT : undefined,
        requestedAt: Date.now(),
        turnId,
        model: MODEL,
      },
      pendingTaskStops: ["toolu_stop_me"],
      cancelRequestedAt: Date.now(),
    });
    return { sessionId, chatId, turnId };
  });
  return {
    t: t.withIdentity({ subject: CLERK_ID }),
    stranger: t.withIdentity({ subject: STRANGER_CLERK_ID }),
    ...ids,
  };
}

async function readTurnState(
  t: Awaited<ReturnType<typeof createStagedTurnFixture>>["t"],
  ids: { chatId: string; turnId: string },
) {
  return await t.run(async (ctx) => {
    const turnId = ctx.db.normalizeId("turns", ids.turnId);
    const chatId = ctx.db.normalizeId("sessionChats", ids.chatId);
    if (!turnId || !chatId) throw new Error("missing fixture ids");
    const turn = await ctx.db.get(turnId);
    const chat = await ctx.db.get(chatId);
    return {
      state: turn?.state,
      leaseGeneration: turn?.leaseGeneration,
      leaseExpiresAt: turn?.leaseExpiresAt,
      chatPendingPrompt: chat?.pendingTurn?.prompt,
      cancelRequestedAt: chat?.cancelRequestedAt,
      pendingTaskStops: chat?.pendingTaskStops,
    };
  });
}

describe("a daemon only takes the running lease when it is idle", () => {
  test(
    "a busy poll leaves the prompt staged and the lease untaken",
    async () => {
      const { t, chatId, turnId } = await createStagedTurnFixture();

      const claim = await t.mutation(api._sessions.workflow.claimPendingTurn, {
        chatId,
        model: MODEL,
        acceptTurn: false,
      });

      expect(claim.prompt).toBeNull();
      const after = await readTurnState(t, { chatId, turnId });
      expect(after.state).toBe("staged");
      expect(after.leaseGeneration).toBe(0);
      expect(after.chatPendingPrompt).toBe(PROMPT);
    },
    TIMEOUT_MS,
  );

  test(
    "a busy poll still drains the interrupt and stop-task signals",
    async () => {
      const { t, chatId, turnId } = await createStagedTurnFixture();

      const claim = await t.mutation(api._sessions.workflow.claimPendingTurn, {
        chatId,
        model: MODEL,
        acceptTurn: false,
      });

      expect(claim.cancelRequested).toBe(true);
      expect(claim.stopTaskToolUseIds).toEqual(["toolu_stop_me"]);
      const after = await readTurnState(t, { chatId, turnId });
      expect(after.cancelRequestedAt).toBeUndefined();
      expect(after.pendingTaskStops).toBeUndefined();
    },
    TIMEOUT_MS,
  );

  test(
    "the next idle poll claims the same prompt and takes the lease",
    async () => {
      const { t, chatId, turnId } = await createStagedTurnFixture();

      await t.mutation(api._sessions.workflow.claimPendingTurn, {
        chatId,
        model: MODEL,
        acceptTurn: false,
      });
      const claim = await t.mutation(api._sessions.workflow.claimPendingTurn, {
        chatId,
        model: MODEL,
        acceptTurn: true,
      });

      expect(claim.prompt).toBe(PROMPT);
      expect(claim.turnLifecycle).toBe("durable");
      const after = await readTurnState(t, { chatId, turnId });
      expect(after.state).toBe("running");
      expect(after.leaseGeneration).toBe(1);
      expect(after.chatPendingPrompt).toBeUndefined();
      expect(after.leaseExpiresAt).toBeLessThanOrEqual(
        Date.now() + TURN_RUNNING_LEASE_MS,
      );
    },
    TIMEOUT_MS,
  );

  test(
    "a sandbox too old to send the flag still gets its turn",
    async () => {
      const { t, chatId, turnId } = await createStagedTurnFixture();

      const claim = await t.mutation(api._sessions.workflow.claimPendingTurn, {
        chatId,
        model: MODEL,
      });

      expect(claim.prompt).toBe(PROMPT);
      const after = await readTurnState(t, { chatId, turnId });
      expect(after.state).toBe("running");
    },
    TIMEOUT_MS,
  );
});

test("only a live claim reads the large prompt and closing releases it", async () => {
  const prompt = "x".repeat(64_000);
  const { t, chatId } = await createStagedTurnFixture(prompt);
  const claim = (claimId: string, acceptTurn = true) =>
    t.run(async (ctx) => {
      const result = await ctx.runMutation(api.sessionWorkflow.claimPendingTurn, {
        chatId, model: MODEL, claimId, acceptTurn,
      });
      const { bytesRead, bytesWritten } = await ctx.meta.getTransactionMetrics();
      return { result, read: bytesRead.used, written: bytesWritten.used };
    });

  const busy = await claim("busy", false);
  expect(busy.result.prompt).toBeNull();
  expect(busy.read + busy.written).toBeLessThan(3_000);

  const first = await claim("delivery");
  expect(first.result.prompt).toBe(prompt);
  expect(first.read + first.written).toBeLessThan(prompt.length + 4_000);
  const recovery = await t.mutation(internal.sessionWorkflow.restageOpenTurn, { chatId });
  expect(recovery.restaged).toBe(false);
  const replay = await claim("delivery");
  expect(replay.result).toEqual(first.result);
  expect(replay.written).toBe(0);

  const ack = await claim("next");
  expect(ack.result.prompt).toBeNull();
  expect(ack.read + ack.written).toBeLessThan(2_000);
  await t.run(async (ctx) => {
    await closeOpenTurn(ctx, chatId, "cancelled");
    expect(await ctx.db.query("daemonTurnPrompts").first()).toBeNull();
  });
}, TIMEOUT_MS);

describe("the signal a warm daemon waits on", () => {
  test("setup blocks only its own turn and never blocks stop signals", async () => {
    const { t, sessionId, chatId } = await createStagedTurnFixture();
    await t.run(async ({ db }) => {
      const session = await db.get(sessionId);
      if (!session) throw new Error("Missing session");
      await insertStandaloneSession(db, {
        repoId: session.repoId, userId: session.userId, title: "Sibling",
        status: "active", sandboxSetupPending: true,
      });
      await db.patch(sessionId, { sandboxSetupPending: true });
    });
    const pending = () => t.query(api.sessionWorkflow.hasPendingClaim, { chatId });
    const claim = () => t.mutation(api.sessionWorkflow.claimPendingTurn, { chatId, model: MODEL });
    expect(await pending()).toBe(true);
    expect(await claim()).toMatchObject({ prompt: null, cancelRequested: true });
    expect(await pending()).toBe(false);
    await t.run(({ db }) => db.patch(sessionId, { sandboxSetupPending: undefined }));
    expect(await pending()).toBe(true);
    expect((await claim()).prompt).toBe(PROMPT);
  }, TIMEOUT_MS);

  test(
    "is true while a claim would hand something over, and false once drained",
    async () => {
      const { t, chatId } = await createStagedTurnFixture();
      const isPending = () =>
        t.query(api.sessionWorkflow.hasPendingClaim, { chatId });
      const claim = (acceptTurn: boolean) =>
        t.mutation(api.sessionWorkflow.claimPendingTurn, {
          chatId,
          model: MODEL,
          acceptTurn,
        });

      expect(await isPending()).toBe(true);
      await claim(false);
      expect(await isPending()).toBe(true);
      await claim(true);
      expect(await isPending()).toBe(false);

      for (const work of [
        { cancelRequestedAt: Date.now() },
        { pendingTaskStops: ["toolu_stop_me"] },
        { steerRequestedAt: Date.now() - 1 },
      ]) {
        await t.run((ctx) => ctx.db.patch(chatId, work));
        expect(await isPending()).toBe(true);
        await t.mutation(api.sessionWorkflow.claimPendingTurn, {
          chatId,
          model: MODEL,
          acceptTurn: false,
          acceptSteer: true,
        });
        expect(await isPending()).toBe(false);
      }
    },
    TIMEOUT_MS,
  );

  test(
    "refuses a user without access to the repo",
    async () => {
      const { t, stranger, chatId } = await createStagedTurnFixture();
      await t.run((ctx) =>
        ctx.db.insert("users", { clerkId: STRANGER_CLERK_ID }),
      );

      await expect(
        stranger.query(api.sessionWorkflow.hasPendingClaim, { chatId }),
      ).rejects.toThrow("Not authorized");
    },
    TIMEOUT_MS,
  );
});

describe("a daemon that predates session chats", () => {
  test(
    "claims the Main chat's turn by sessionId",
    async () => {
      const { t, sessionId, chatId, turnId } = await createStagedTurnFixture();

      const claim = await t.mutation(api._sessions.workflow.claimPendingTurn, {
        sessionId,
        model: MODEL,
      });

      expect(claim.prompt).toBe(PROMPT);
      const after = await readTurnState(t, { chatId, turnId });
      expect(after.state).toBe("running");
      expect(after.chatPendingPrompt).toBeUndefined();
    },
    TIMEOUT_MS,
  );

  test(
    "gets an empty claim while the session has no chat yet",
    async () => {
      const t = convexTest(schema, modules);
      const sessionId = await t.run(async (ctx) => {
        const userId = await ctx.db.insert("users", { clerkId: CLERK_ID });
        const repoId = await ctx.db.insert("githubRepos", {
          owner: "eva",
          name: "claim-legacy-test",
          installationId: 1,
        });
        return await insertStandaloneSession(ctx.db, {
          repoId,
          userId,
          title: "Not backfilled",
          status: "active",
        });
      });
      const authed = t.withIdentity({ subject: CLERK_ID });

      const claim = await authed.mutation(
        api._sessions.workflow.claimPendingTurn,
        { sessionId, model: MODEL },
      );

      expect(claim.prompt).toBeNull();
      const chats = await t.run(
        async (ctx) => await ctx.db.query("sessionChats").collect(),
      );
      expect(chats).toEqual([]);
    },
    TIMEOUT_MS,
  );
});

describe("a daemon that lost the reply to its claim", () => {
  test(
    "gets the same turn, stop and cancel again from the same claim",
    async () => {
      const { t, chatId, turnId } = await createStagedTurnFixture();
      const claimArgs = {
        chatId,
        model: MODEL,
        acceptTurn: true,
        claimId: "claim-1",
      };
      const lost = await t.mutation(
        api._sessions.workflow.claimPendingTurn,
        claimArgs,
      );
      const again = await t.mutation(
        api._sessions.workflow.claimPendingTurn,
        claimArgs,
      );

      expect(again).toEqual(lost);
      expect(again).toMatchObject({
        prompt: PROMPT,
        cancelRequested: true,
        stopTaskToolUseIds: ["toolu_stop_me"],
      });
      const after = await readTurnState(t, { chatId, turnId });
      expect(after.leaseGeneration).toBe(1);
    },
    TIMEOUT_MS,
  );

  test(
    "does not get a turn that has ended, and the next claim starts clean",
    async () => {
      const { t, chatId, turnId } = await createStagedTurnFixture();
      const claim = (claimId: string) =>
        t.mutation(api._sessions.workflow.claimPendingTurn, {
          chatId,
          model: MODEL,
          acceptTurn: true,
          claimId,
        });
      await claim("claim-1");
      await t.run(async (ctx) => {
        await ctx.db.patch(turnId, { open: false, state: "done" });
      });

      expect((await claim("claim-1")).prompt).toBeNull();
      expect(await claim("claim-2")).toMatchObject({
        prompt: null,
        cancelRequested: false,
        stopTaskToolUseIds: [],
      });
      const chat = await t.run(async (ctx) => await ctx.db.get(chatId));
      expect(chat?.lastClaim).toBeUndefined();
    },
    TIMEOUT_MS,
  );
});
