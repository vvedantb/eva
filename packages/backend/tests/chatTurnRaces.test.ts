import { convexTest } from "convex-test";
import { afterEach, beforeEach, describe, expect, test, vi } from "bun:test";
import workflowTest from "@convex-dev/workflow/test";
import { USAGE_LIMIT_RESUME_PROMPT } from "@eva/shared/agentTurnLimits";
import { api, internal } from "../convex/_generated/api";
import schema from "../convex/schema";
import { openSessionChatTurn } from "../convex/_chat/turnStore";
import { modules } from "./_helpers/convexModules";
import { insertStandaloneSession } from "./_helpers/sessions";

const TIMEOUT_MS = 30_000;
const CLERK_ID = "clerk|ada";
const CLAUDE = "claude:sonnet";
const CODEX = "codex:gpt-5.5";
const HOUR_MS = 60 * 60 * 1000;

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["setTimeout"] });
});
afterEach(() => {
  vi.useRealTimers();
});

async function fixture() {
  const t = convexTest(schema, modules);
  workflowTest.register(t);
  const ids = await t.run(async (ctx) => {
    const userId = await ctx.db.insert("users", { clerkId: CLERK_ID });
    const repoId = await ctx.db.insert("githubRepos", {
      owner: "vvedantb",
      name: "eva",
      installationId: 1,
      connectedBy: userId,
    });
    const sessionId = await insertStandaloneSession(ctx.db, {
      repoId,
      userId,
      title: "Fix it",
      status: "active",
      sandboxId: "sbx_1",
    });
    const chatId = await ctx.db.insert("sessionChats", {
      sessionId,
      repoId,
      userId,
      lastModel: CLAUDE,
    });
    return { userId, repoId, sessionId, chatId };
  });
  return { t, asUser: t.withIdentity({ subject: CLERK_ID }), ...ids };
}
type Fixture = Awaited<ReturnType<typeof fixture>>;

const stageTurn = (f: Fixture) =>
  f.t.run(async (ctx) => {
    const now = Date.now();
    await ctx.db.insert("messages", {
      parentId: f.chatId,
      role: "user",
      content: "fix the header",
      timestamp: now,
      userId: f.userId,
    });
    const placeholderMessageId = await ctx.db.insert("messages", {
      parentId: f.chatId,
      role: "assistant",
      content: "",
      timestamp: now,
    });
    const turnId = await openSessionChatTurn(ctx, {
      chatId: f.chatId,
      sessionId: f.sessionId,
      streamingEntityId: String(f.chatId),
      placeholderMessageId,
      prompt: "fix the header",
      model: CLAUDE,
      repoId: f.repoId,
    });
    await ctx.db.patch(f.chatId, {
      pendingTurn: { prompt: "fix the header", requestedAt: now, turnId },
    });
    return turnId;
  });

const queue = (f: Fixture) =>
  f.t.run((ctx) =>
    ctx.db
      .query("queuedMessages")
      .withIndex("by_parent_and_order", (q) => q.eq("parentId", f.chatId))
      .collect(),
  );

test(
  "a message sent just before the agent continues by itself still runs",
  async () => {
    const f = await fixture();
    const turnId = await stageTurn(f);
    const opened = await f.asUser.mutation(
      api._sessions.workflow.openSyntheticTurn,
      { chatId: f.chatId, model: CLAUDE },
    );
    if (opened) {
      await f.asUser.mutation(api._sessions.workflow.completeSyntheticTurn, {
        chatId: f.chatId,
        messageId: opened.messageId,
        turnId: opened.turnId,
        leaseGeneration: opened.leaseGeneration,
        success: true,
        result: "The background agent is done",
        error: null,
        activityLog: null,
      });
    }
    const claim = await f.asUser.mutation(
      api._sessions.workflow.claimPendingTurn,
      { chatId: f.chatId, model: CLAUDE, acceptTurn: true },
    );
    expect(claim).toMatchObject({ prompt: "fix the header", turnId });
  },
  TIMEOUT_MS,
);

describe("after a turn hits its usage limit", () => {
  async function limited() {
    const f = await fixture();
    const accountId = await f.t.run(async (ctx) => {
      const now = Date.now();
      await ctx.db.insert("messages", {
        parentId: f.chatId,
        role: "user",
        content: "fix the header",
        timestamp: now - 2,
        userId: f.userId,
        model: CLAUDE,
        credentialSourceLabel: "Team",
      });
      await ctx.db.insert("messages", {
        parentId: f.chatId,
        role: "assistant",
        content: "Error: You've hit your session limit",
        timestamp: now - 1,
        finishedAt: now - 1,
        errorType: "rate_limit",
        limitResetAt: now + HOUR_MS,
      });
      return await ctx.db.insert("userProviderAccounts", {
        userId: f.userId,
        provider: "claude",
        label: "Mine",
        credentials: [],
        createdAt: now,
        updatedAt: now,
      });
    });
    await drain(f);
    const resumes = await queue(f);
    expect(resumes.map((row) => row.content)).toEqual([USAGE_LIMIT_RESUME_PROMPT]);
    return { ...f, accountId, resumeId: resumes[0]._id };
  }
  const drain = (f: Fixture) =>
    f.t.mutation(internal._queues.helpers.drainQueueAfterBackgroundAgents, {
      parentId: f.chatId,
    });

  test(
    "a cancelled auto-resume stays cancelled when a background agent ends",
    async () => {
      const f = await limited();
      await f.asUser.mutation(api.queuedMessages.remove, { id: f.resumeId });
      await drain(f);
      expect(await queue(f)).toEqual([]);
    },
    TIMEOUT_MS,
  );

  test(
    "a retry on another account replaces the auto-resume",
    async () => {
      const f = await limited();
      await f.asUser.mutation(api._sessions.execution.retryLastTurnWithAccount, {
        chatId: f.chatId,
        providerAccountId: f.accountId,
      });
      expect(await queue(f)).toEqual([]);
    },
    TIMEOUT_MS,
  );
});

test(
  "a steer for another model interrupts the running agent instead of joining it",
  async () => {
    const f = await fixture();
    const steerId = await f.t.run(async (ctx) => {
      const turnId = await openSessionChatTurn(ctx, {
        chatId: f.chatId,
        sessionId: f.sessionId,
        streamingEntityId: String(f.chatId),
        model: CLAUDE,
        repoId: f.repoId,
      });
      await ctx.db.patch(turnId, { state: "running", workflowId: "wf-running" });
      await ctx.db.patch(f.chatId, { lastModel: CODEX });
      return await ctx.db.insert("queuedMessages", {
        parentId: f.chatId,
        content: "use the other API",
        createdAt: 1,
        order: 1,
        userId: f.userId,
        model: CODEX,
      });
    });
    await f.asUser.mutation(api.queuedMessages.steer, { id: steerId });
    const claim = await f.asUser.mutation(
      api._sessions.workflow.claimPendingTurn,
      { chatId: f.chatId, model: CLAUDE, acceptTurn: false, acceptSteer: true },
    );
    expect(claim.steers).toEqual([]);
  },
  TIMEOUT_MS,
);

describe("while the workspace is restored", () => {
  test(
    "an agent without a daemon waits for the files",
    async () => {
      vi.useRealTimers();
      const f = await fixture();
      const args = { sessionId: f.sessionId };
      await f.t.mutation(internal.sessions.beginRestore, {
        ...args,
        repoCount: 1,
      });
      let waiting = true;
      const wait = f.t
        .action(internal.sessionWorkflow.waitForSessionSetup, args)
        .then(() => {
          waiting = false;
        });
      await new Promise((resolve) => setTimeout(resolve, 300));
      const waitedForFiles = waiting;
      await f.t.mutation(internal.sessions.finishRestore, args);
      await wait;
      expect(waitedForFiles).toBe(true);
    },
    TIMEOUT_MS,
  );

  test(
    "a restore of several repos keeps its hold until the last one can finish",
    async () => {
      vi.useFakeTimers();
      const f = await fixture();
      const args = { sessionId: f.sessionId, repoCount: 4 };
      expect(await f.t.mutation(internal.sessions.beginRestore, args)).toBe(true);
      vi.advanceTimersByTime(4 * 2 * 60_000);
      expect(await f.t.mutation(internal.sessions.beginRestore, args)).toBe(false);
      vi.advanceTimersByTime(2 * 60_000);
      expect(await f.t.mutation(internal.sessions.beginRestore, args)).toBe(true);
    },
    TIMEOUT_MS,
  );

  test(
    "a second restore does not start",
    async () => {
      const f = await fixture();
      const args = { sessionId: f.sessionId, repoCount: 1 };
      expect(await f.t.mutation(internal.sessions.beginRestore, args)).toBe(true);
      expect(await f.t.mutation(internal.sessions.beginRestore, args)).toBe(false);
    },
    TIMEOUT_MS,
  );
});

test(
  "a recap whose writer died can be asked for again",
  async () => {
    vi.useFakeTimers();
    const f = await fixture();
    const ask = async () => {
      await f.asUser.mutation(api.chatRecaps.requestFull, { parentId: f.chatId });
      const row = await f.asUser.query(api.chatRecaps.forChat, {
        parentId: f.chatId,
      });
      return row?._id;
    };
    const first = await ask();
    expect(first).toBeDefined();
    expect(await ask()).toBe(first);
    await f.t.run(async (ctx) => {
      for (const job of await ctx.db.system.query("_scheduled_functions").collect()) {
        if (job.name.includes("generateChatRecap")) await ctx.scheduler.cancel(job._id);
      }
    });
    vi.advanceTimersByTime(11 * 60_000);
    expect(await ask()).not.toBe(first);
  },
  TIMEOUT_MS,
);
