import { stageCompletionActivity } from "../convex/_sessions/workflow";
import { fullActivity } from "../convex/_messages/activityLog";
import { openActivity } from "../convex/_chat/openActivity";
import { TURN_BACKSTOP_ERROR, TURN_BACKSTOP_MS } from "@eva/shared/agentTurnLimits";
import { convexTest } from "convex-test";
import { afterEach, beforeEach, describe, expect, test, vi } from "bun:test";
import { internal } from "../convex/_generated/api";
import schema from "../convex/schema";
import {
  acquireTurnLease,
  closeTurn,
  graceExpiredTurnLease,
  openSessionChatTurn,
  openTurn,
  renewTurnLease,
} from "../convex/_chat/turnStore";
import {
  sessionChatAdapter,
  turnAdapterForEntity,
} from "../convex/_chat/surfaceAdapters";
import { loadSessionChat } from "../convex/_sessionChats/helpers";
import { finalizeStaleChatTurn } from "../convex/_chat/stallWatchdog";
import { shouldWriteTurnLeaseRenewal } from "../convex/_chat/turnLease";
import { STALL_ALERT_TEXT } from "../convex/_chat/stallRetry";
import { rollbackQueuedChatStart } from "../convex/_queues/helpers";
import {
  appendCurrentTurnLease,
  beginTurnOwnership,
  endTurnOwnership,
  getLeaseTerminalReason,
  noteHeartbeatResponse,
} from "../callback-src/runtime/turnLease";
import type { JsonObject } from "../callback-src/types";
import { modules } from "./_helpers/convexModules";
import { insertStandaloneSession } from "./_helpers/sessions";


async function createSessionFixture() {
  const t = convexTest(schema, modules);
  const ids = await t.run(async (ctx) => {
    const userId = await ctx.db.insert("users", {});
    const repoId = await ctx.db.insert("githubRepos", {
      owner: "eva",
      name: "turn-lifecycle-test",
      installationId: 1,
    });
    const sessionId = await insertStandaloneSession(ctx.db, {
      repoId,
      userId,
      title: "Lifecycle test",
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
      prompt: "hi",
      model: "claude:sonnet",
      repoId,
    });
    return { sessionId, chatId, placeholderMessageId, turnId, userId };
  });
  return { t, ...ids };
}

describe("turn lifecycle integration", () => {
  test("the workflow transfers one large log to the reply and ignores a replay", async () => {
    const { t, turnId, chatId, placeholderMessageId } = await createSessionFixture();
    const log = JSON.stringify([{ type: "bash", output: { text: "x".repeat(80_000) } }]);
    const staged = await t.run(async (ctx) => {
      const turn = await ctx.db.get(turnId);
      if (!turn) throw new Error("missing turn");
      return stageCompletionActivity(ctx, turn, log);
    });
    expect(JSON.stringify(staged).length).toBeLessThan(200);
    const args = { ...staged, chatId, turnId, success: true, error: null, result: "done" };
    await t.mutation(internal.sessionWorkflow.saveResult, args);
    await t.mutation(internal.sessionWorkflow.saveResult, { ...args, result: "duplicate" });
    await t.run(async ({ db }) => {
      const message = await db.get(placeholderMessageId);
      if (!message) throw new Error("missing reply");
      expect(message.content).toBe("done");
      expect(message.foldedActivity?.id).toBe(staged.stagedActivityId);
      expect(await fullActivity(db, message)).toBe(log);
      expect((await db.query("messageActivityLogs").collect()).length).toBe(1);
      expect((await db.get(turnId))?.pendingActivity).toBeUndefined();
    });
  });

  test("cancelling before save releases the staged log and rejects a late reply", async () => {
    const { t, turnId, chatId, placeholderMessageId } = await createSessionFixture();
    const log = JSON.stringify([{ type: "bash", output: { text: "x".repeat(10_000) } }]);
    const staged = await t.run(async (ctx) => {
      const turn = await ctx.db.get(turnId);
      if (!turn) throw new Error("missing turn");
      const staged = await stageCompletionActivity(ctx, turn, log);
      await closeTurn(ctx, turn, "cancelled");
      return staged;
    });
    await t.mutation(internal.sessionWorkflow.saveResult, {
      ...staged, chatId, turnId, success: true, error: null, result: "late",
    });
    await t.run(async ({ db }) => {
      expect(await db.query("messageActivityLogs").first()).toBeNull();
      expect((await db.get(placeholderMessageId))?.content).toBe("");
    });
  });

  test("only turns needing a fresh prompt return one in the workflow journal", async () => {
    const { t, chatId, userId } = await createSessionFixture();
    const args = { chatId, userId, model: "claude:sonnet" as const };
    const ready = await t.query(internal.sessionWorkflow.getSessionData, args);
    const rebuilt = await t.query(internal.sessionWorkflow.getSessionData, { ...args, message: "new instructions" });
    expect(ready.prompt).toBeUndefined();
    expect(rebuilt.prompt).toContain("new instructions");
    expect(ready.branchName).toBe(rebuilt.branchName);
  });

  test("queued workflow start rollback closes its Turn and removes its placeholder", async () => {
    const { t, chatId, sessionId, placeholderMessageId, turnId } =
      await createSessionFixture();
    const activity = () => t.run(({ db }) => openActivity(db, { sessionId }));
    expect((await activity()).map(row => row.entityId)).toEqual([chatId]);

    await t.run(
      async (ctx) =>
        await rollbackQueuedChatStart(ctx, {
          entityId: chatId,
          turnId,
          placeholderMessageId,
        }),
    );

    const rows = await t.run(async (ctx) => ({
      turn: await ctx.db.get(turnId),
      placeholder: await ctx.db.get(placeholderMessageId),
    }));
    expect(await activity()).toEqual([]);
    expect(rows.turn?.open).toBe(false);
    expect(rows.turn?.state).toBe("error");
    expect(rows.placeholder).toBeNull();
  });

  test("each claim bumps the lease generation and fences the older one", async () => {
    const { t, turnId } = await createSessionFixture();
    const claim = async (): Promise<number | undefined> =>
      await t.run(async (ctx) => {
        const turn = await ctx.db.get(turnId);
        if (!turn) throw new Error("missing turn");
        const identity = await acquireTurnLease(ctx, turn, "running");
        return identity?.leaseGeneration;
      });
    const renew = async (leaseGeneration: number) =>
      await t.run(
        async (ctx) =>
          await renewTurnLease(ctx, {
            turnId: String(turnId),
            leaseGeneration,
          }),
      );

    expect(await claim()).toBe(1);
    expect(await renew(1)).toMatchObject({ status: "renewed" });

    expect(await claim()).toBe(2);

    expect(await renew(1)).toEqual({
      status: "terminal",
      reason: "superseded",
    });
    expect(await renew(2)).toMatchObject({ status: "renewed" });
  });

  test("a heartbeat for a closed or unknown turn is told to stop", async () => {
    const { t, sessionId, turnId } = await createSessionFixture();
    const closed = await t.run(async (ctx) => {
      await ctx.db.patch(turnId, { open: false, state: "done" });
      return await renewTurnLease(ctx, {
        turnId: String(turnId),
        leaseGeneration: 0,
      });
    });
    expect(closed).toEqual({ status: "terminal", reason: "closed" });

    const unknown = await t.run(
      async (ctx) =>
        await renewTurnLease(ctx, {
          turnId: String(sessionId),
          leaseGeneration: 0,
        }),
    );
    expect(unknown).toEqual({ status: "terminal", reason: "unknown_turn" });
  });

  test("a fresh running lease is not rewritten by a second heartbeat", async () => {
    const { t, turnId } = await createSessionFixture();
    const first = await t.run(async (ctx) => {
      const turn = await ctx.db.get(turnId);
      if (!turn) throw new Error("missing turn");
      return await renewTurnLease(ctx, {
        turnId: String(turnId),
        leaseGeneration: turn.leaseGeneration,
      });
    });
    expect(first.status).toBe("renewed");

    const second = await t.run(async (ctx) => {
      const before = await ctx.db.get(turnId);
      if (!before) throw new Error("missing turn");
      const result = await renewTurnLease(ctx, {
        turnId: String(turnId),
        leaseGeneration: before.leaseGeneration,
      });
      const after = await ctx.db.get(turnId);
      return {
        result,
        leaseExpiresAt: before.leaseExpiresAt,
        afterExpiresAt: after?.leaseExpiresAt,
        afterState: after?.state,
      };
    });

    expect(second.result.status).toBe("renewed");
    expect(second.afterExpiresAt).toBe(second.leaseExpiresAt);
    expect(second.afterState).toBe("running");
  });

  test("an expired lease on a live process is graced and stamped once", async () => {
    const { t, turnId } = await createSessionFixture();
    const expireLease = async () =>
      await t.run(async (ctx) => {
        await ctx.db.patch(turnId, {
          state: "running",
          leaseExpiresAt: Date.now() - 1,
        });
      });
    const grace = async () =>
      await t.run(async (ctx) => {
        const turn = await ctx.db.get(turnId);
        if (!turn) throw new Error("missing turn");
        await graceExpiredTurnLease(ctx, turn, Date.now());
        return await ctx.db.get(turnId);
      });

    await expireLease();
    const first = await grace();
    expect(first?.open).toBe(true);
    expect(first?.leaseExpiresAt).toBeGreaterThan(Date.now());
    expect(first?.silentSince).toBeGreaterThan(0);

    await expireLease();
    const second = await grace();
    expect(second?.silentSince).toBe(first?.silentSince);
    expect(second?.leaseExpiresAt).toBeGreaterThan(Date.now());
  });

  test("a recovered daemon's heartbeat clears the silent marker", async () => {
    const { t, turnId } = await createSessionFixture();
    const leaseGeneration = await t.run(async (ctx) => {
      const turn = await ctx.db.get(turnId);
      if (!turn) throw new Error("missing turn");
      const identity = await acquireTurnLease(ctx, turn, "running");
      if (!identity) throw new Error("lease not acquired");
      await ctx.db.patch(turnId, { leaseExpiresAt: Date.now() - 1 });
      const expired = await ctx.db.get(turnId);
      if (!expired) throw new Error("missing turn");
      await graceExpiredTurnLease(ctx, expired, Date.now());
      return identity.leaseGeneration;
    });

    const stamped = await t.run(async (ctx) => await ctx.db.get(turnId));
    expect(stamped?.silentSince).toBeGreaterThan(0);
    expect(stamped?.leaseExpiresAt).toBeGreaterThan(Date.now() + 60_000);

    const renewed = await t.run(async (ctx) => {
      const verdict = await renewTurnLease(ctx, {
        turnId: String(turnId),
        leaseGeneration,
      });
      return { verdict, turn: await ctx.db.get(turnId) };
    });
    expect(renewed.verdict.status).toBe("renewed");
    expect(renewed.turn?.silentSince).toBeUndefined();
  });

  test("a silent-timeout finalisation closes the turn with the stall alert", async () => {
    const { t, placeholderMessageId, turnId } = await createSessionFixture();
    await t.run(async (ctx) => {
      await ctx.db.patch(turnId, {
        state: "running",
        leaseExpiresAt: Date.now() - 1,
        silentSince: Date.now() - 10 * 60 * 1000,
      });
    });

    vi.useFakeTimers();
    try {
      await t.mutation(internal.turns.finalizeExpired, {
        turnId,
        cause: "silent_timeout",
      });
      await t.finishAllScheduledFunctions(vi.runAllTimers);
    } finally {
      vi.useRealTimers();
    }

    const rows = await t.run(async (ctx) => ({
      turn: await ctx.db.get(turnId),
      placeholder: await ctx.db.get(placeholderMessageId),
    }));
    expect(rows.turn?.open).toBe(false);
    expect(rows.turn?.state).toBe("error");
    expect(rows.placeholder?.content).toContain("Turn stalled");
  });

  test("grace closes a turn that passed the absolute backstop limit", async () => {
    const { t, turnId } = await createSessionFixture();
    await t.run(async (ctx) => {
      await ctx.db.patch(turnId, {
        state: "running",
        turnStartedAt: Date.now() - TURN_BACKSTOP_MS - 1,
        leaseExpiresAt: Date.now() - 1,
      });
      const turn = await ctx.db.get(turnId);
      if (!turn) throw new Error("missing turn");
      await graceExpiredTurnLease(ctx, turn, Date.now());
    });

    const turn = await t.run(async (ctx) => await ctx.db.get(turnId));
    expect(turn?.open).toBe(false);
    expect(turn?.state).toBe("error");
    expect(turn?.error).toBe(TURN_BACKSTOP_ERROR);
    expect(turn?.silentSince).toBeUndefined();
  });

  test("graceExpired leaves a turn whose lease was renewed in the meantime", async () => {
    const { t, turnId } = await createSessionFixture();
    const before = await t.run(async (ctx) => {
      await ctx.db.patch(turnId, {
        state: "running",
        leaseExpiresAt: Date.now() + 60_000,
      });
      return await ctx.db.get(turnId);
    });

    await t.mutation(internal.turns.graceExpired, { turnId });

    const after = await t.run(async (ctx) => await ctx.db.get(turnId));
    expect(after?.silentSince).toBeUndefined();
    expect(after?.leaseExpiresAt).toBe(before?.leaseExpiresAt);
    expect(after?.open).toBe(true);
  });

  test.each([
    {
      cause: "sandbox_stopped" as const,
      expected: "Sandbox stopped while this turn was running.",
    },
    { cause: "process_dead" as const, expected: STALL_ALERT_TEXT },
  ])("finalizing with cause $cause reports its own alert", async (scenario) => {
    const { t, placeholderMessageId, turnId } = await createSessionFixture();
    await t.run(async (ctx) => {
      await ctx.db.patch(turnId, {
        state: "running",
        leaseExpiresAt: Date.now() - 1,
      });
    });

    vi.useFakeTimers();
    try {
      await t.mutation(internal.turns.finalizeExpired, {
        turnId,
        cause: scenario.cause,
      });
      await t.finishAllScheduledFunctions(vi.runAllTimers);
    } finally {
      vi.useRealTimers();
    }

    const rows = await t.run(async (ctx) => ({
      turn: await ctx.db.get(turnId),
      placeholder: await ctx.db.get(placeholderMessageId),
    }));
    expect(rows.turn?.open).toBe(false);
    expect(rows.turn?.error).toBe(scenario.expected);
    expect(rows.placeholder?.content).toBe(scenario.expected);
  });

  test("a still-alive beat renews the lease and leaves the live output alone", async () => {
    const { t, chatId, turnId } = await createSessionFixture();
    const entityId = String(chatId);
    const lease = await t.run(async (ctx) => {
      const turn = await ctx.db.get(turnId);
      if (!turn) throw new Error("missing turn");
      const identity = await acquireTurnLease(ctx, turn, "running");
      if (!identity) throw new Error("missing lease");
      await ctx.db.patch(turnId, { leaseExpiresAt: Date.now() + 1 });
      return identity;
    });
    const beat = (fields: { touchOnly: boolean; currentActivity?: string }) =>
      t.mutation(internal.turns.heartbeat, {
        turnId,
        leaseGeneration: lease.leaseGeneration,
        entityId,
        ...fields,
      });
    const read = () =>
      t.run(async (ctx) => ({
        turn: await ctx.db.get(turnId),
        live: await ctx.db.query("streamingActivity").collect(),
      }));

    await beat({ touchOnly: false, currentActivity: '[{"type":"tool"}]' });
    const { live } = await read();
    await t.run((ctx) =>
      ctx.db.patch(turnId, { leaseExpiresAt: Date.now() + 1 }),
    );
    expect(await beat({ touchOnly: true })).toMatchObject({
      status: "renewed",
    });

    const after = await read();
    expect(after.live).toEqual(live);
    expect(after.turn?.leaseExpiresAt).toBeGreaterThan(Date.now() + 1_000);
  });

  test("a background turn is ended only after its lease runs out", async () => {
    const { t, chatId, turnId, placeholderMessageId } =
      await createSessionFixture();
    const steps = Array.from({ length: 20 }, (_, n) => ({ type: "tool", n }));
    await t.run((ctx) =>
      ctx.db.patch(chatId, { syntheticTurnMessageId: placeholderMessageId }),
    );
    await t.mutation(internal.streaming.internalSet, {
      entityId: String(chatId),
      currentActivity: JSON.stringify(steps),
      currentContent: "Half an answer",
    });
    const check = async (leaseExpiresAt: number) => {
      await t.run((ctx) => ctx.db.patch(turnId, { leaseExpiresAt }));
      await t.mutation(internal.sessionWorkflow.handleStaleSyntheticTurn, {
        chatId,
        messageId: placeholderMessageId,
      });
      return await t.run((ctx) => ctx.db.get(placeholderMessageId));
    };

    expect((await check(Date.now() + 60_000))?.finishedAt).toBeUndefined();

    const ended = await check(Date.now() - 1);
    expect(ended?.finishedAt).toBeDefined();
    expect(ended?.content).toBe("Half an answer");
    expect(JSON.parse(ended?.activityLog ?? "")).toEqual(steps);
  });
});

describe("a stale session chat turn torn down by the backstop", () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  async function tearDown(
    f: Awaited<ReturnType<typeof createSessionFixture>>,
    alertText: string,
  ) {
    await f.t.run(async (ctx) => {
      await ctx.db.patch(f.turnId, { workflowId: "chat-workflow" });
      const context = await loadSessionChat(ctx.db, f.chatId);
      if (!context) throw new Error("missing chat");
      await finalizeStaleChatTurn(
        ctx,
        sessionChatAdapter,
        f.chatId,
        context,
        "chat-workflow",
        { text: alertText },
        { sandboxStopped: true },
      );
    });
  }

  test("closes the turn it tears down", async () => {
    const f = await createSessionFixture();
    await tearDown(f, STALL_ALERT_TEXT);
    const turn = await f.t.run(async (ctx) => await ctx.db.get(f.turnId));
    expect(turn?.open).toBe(false);
    expect(turn?.state).toBe("error");
    expect(turn?.error).toBe(STALL_ALERT_TEXT);
  });

  test("keeps an open question and posts no alert", async () => {
    const f = await createSessionFixture();
    const payload = JSON.stringify({ questions: [{ question: "Which?" }] });
    await f.t.run(async (ctx) => {
      await ctx.db.patch(f.placeholderMessageId, { content: "Which one?" });
      await ctx.db.insert("pendingQuestions", {
        entityId: String(f.chatId),
        toolUseId: "toolu_q",
        payload,
        createdAt: Date.now(),
      });
    });
    await tearDown(f, "Execution timed out.");
    const rows = await f.t.run(async (ctx) => ({
      messages: await ctx.db
        .query("messages")
        .withIndex("by_parent", (q) => q.eq("parentId", f.chatId))
        .collect(),
      questions: await ctx.db.query("pendingQuestions").collect(),
    }));
    expect(rows.questions).toHaveLength(0);
    expect(rows.messages.some((m) => m.isSystemAlert === true)).toBe(false);
    expect(rows.messages.at(-1)?.pendingQuestion).toBe(payload);
  });

  test("without a question still posts its alert", async () => {
    const f = await createSessionFixture();
    await f.t.run(async (ctx) => {
      await ctx.db.patch(f.placeholderMessageId, { content: "Working on it" });
    });
    await tearDown(f, "Execution timed out.");
    const messages = await f.t.run(async (ctx) =>
      ctx.db
        .query("messages")
        .withIndex("by_parent", (q) => q.eq("parentId", f.chatId))
        .collect(),
    );
    const last = messages.at(-1);
    expect(last?.isSystemAlert).toBe(true);
    expect(last?.content).toBe("Execution timed out.");
  });

  test("the adapter is picked from the entity id's table", async () => {
    const f = await createSessionFixture();
    const kinds = await f.t.run(async (ctx) => {
      const session = await ctx.db.get(f.sessionId);
      if (!session) throw new Error("missing session");
      const now = Date.now();
      const projectId = await ctx.db.insert("projects", {
        repoId: session.repoId,
        userId: session.userId,
        title: "Pick",
        rawInput: "pick",
        updatedAt: now,
      });
      const visit = {
        chat: (adapter: { kind: string }) => adapter.kind,
        agent: (owner: { kind: string }) => owner.kind,
      };
      return [f.chatId, projectId, "not-an-id"].map((entityId) =>
        turnAdapterForEntity(ctx.db, { entityId }, visit),
      );
    });
    expect(kinds).toEqual(["sessionChat", null, null]);
  });
});

describe("expired turns with no owning surface", () => {
  test("a turn keyed by a session id is closed", async () => {
    vi.useFakeTimers();
    try {
      const { t, sessionId } = await createSessionFixture();
      const turnId = await t.run(async (ctx) => {
        const session = await ctx.db.get(sessionId);
        if (!session) throw new Error("fixture: session missing");
        const id = await openTurn(ctx, {
          entityId: sessionId,
          streamingEntityId: String(sessionId),
          model: "claude:sonnet",
          repoId: session.repoId,
        });
        await ctx.db.patch(id, { leaseExpiresAt: Date.now() - 1 });
        return id;
      });
      await t.mutation(internal.turns.finalizeExpired, {
        turnId,
        cause: "process_dead",
      });
      const turn = await t.run(async (ctx) => ctx.db.get(turnId));
      expect(turn?.open).toBe(false);
      expect(turn?.state).toBe("error");
    } finally {
      vi.useRealTimers();
    }
  });
});

describe("turn lease renewal writes", () => {
  const now = 1_000_000;
  const durationMs = 120_000;

  test("a state with no lease duration always writes", () => {
    expect(
      shouldWriteTurnLeaseRenewal({
        currentState: "running",
        nextState: "running",
        leaseExpiresAt: now + durationMs,
        now,
        durationMs: 0,
      }),
    ).toBe(true);
  });
});

describe("turn lifecycle rollout", () => {
  test("the shared completion helper carries the current lease into fatal payloads", () => {
    beginTurnOwnership("claim", { turnId: "turn-1", leaseGeneration: 7 });
    const args: JsonObject = { success: false };
    appendCurrentTurnLease(args);
    endTurnOwnership();
    expect(args).toEqual({
      success: false,
      turnId: "turn-1",
      leaseGeneration: 7,
    });
  });

  test("an authenticated fallback heartbeat propagates a terminal fence", () => {
    const lease = { turnId: "turn-1", leaseGeneration: 7 };
    beginTurnOwnership("claim", lease);
    expect(
      noteHeartbeatResponse(
        {
          status: "success",
          value: {
            accepted: false,
            lease: { status: "terminal", reason: "superseded" },
          },
        },
        lease,
      ),
    ).toBe(true);
    expect(getLeaseTerminalReason()).toBe("superseded");
    endTurnOwnership();
  });
});
