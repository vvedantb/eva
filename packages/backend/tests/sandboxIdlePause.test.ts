import { convexTest } from "convex-test";
import { Presence } from "@convex-dev/presence";
import presenceTest from "@convex-dev/presence/test";
import { afterEach, beforeEach, describe, expect, test, vi } from "bun:test";
import { components, internal } from "../convex/_generated/api";
import type { Id } from "../convex/_generated/dataModel";
import type { MutationCtx } from "../convex/_generated/server";
import schema from "../convex/schema";
import { sandboxPausedAlertText, sandboxPresenceRoomId } from "@eva/shared";
import { modules } from "./_helpers/convexModules";
import { insertProjectSession, insertStandaloneSession } from "./_helpers/sessions";

const TIMEOUT_MS = 30_000;
const HOUR = 60 * 60 * 1000;

async function fixture() {
  const t = convexTest(schema, modules);
  presenceTest.register(t);
  const ids = await t.run(async (ctx) => {
    const userId = await ctx.db.insert("users", { clerkId: "clerk|idle" });
    const repoId = await ctx.db.insert("githubRepos", {
      owner: "vvedantb",
      name: "eva",
      installationId: 1,
      connectedBy: userId,
    });
    const now = Date.now();
    const sessionId = await insertStandaloneSession(ctx.db, {
      repoId,
      userId,
      title: "Idle session",
      status: "active",
      sandboxId: "sbx-session",
      updatedAt: now - 3 * HOUR,
    });
    const projectId = await ctx.db.insert("projects", {
      repoId,
      userId,
      title: "Project",
      rawInput: "Project",
    });
    const taskSessionId = await insertProjectSession(ctx.db, {
      projectId,
      repoId,
      userId,
      title: "Idle task",
      workStatus: "in_progress",
      status: "active",
      sandboxId: "sbx-task",
      createdAt: now - 3 * HOUR,
      updatedAt: now - 3 * HOUR,
    });
    return { userId, repoId, sessionId, taskSessionId };
  });
  return { t, ...ids };
}

type Fixture = Awaited<ReturnType<typeof fixture>>;

async function setMode(
  t: Fixture["t"],
  mode: "off" | "on",
): Promise<void> {
  await t.run(async (ctx) => {
    await ctx.db.insert("appSettings", {
      sandboxAutoStopEnabled: false,
      sandboxAutoStopTime: "22:00",
      sandboxAutoStopTimeZone: "UTC",
      sandboxIdlePauseMode: mode,
      sandboxIdleAfterAgentMinutes: 5,
      sandboxIdleAfterInteractionMinutes: 20,
    });
  });
}

function sessionStatus(t: Fixture["t"], id: Id<"sessions">) {
  return t.run(async (ctx) => (await ctx.db.get(id))?.status);
}

describe("idle pause sweep", () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ["setTimeout"] });
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  test(
    "no settings row means on at 60 min: hours-idle sandboxes pause, a fresh one does not",
    async () => {
      const { t, sessionId, taskSessionId } = await fixture();
      const settings = await t.query(
        internal.sandboxIdlePause.getSettingsInternal,
        {},
      );
      expect(settings).toEqual({
        mode: "on",
        afterAgentMs: 5 * 60_000,
        afterInteractionMs: 60 * 60_000,
      });
      await t.mutation(internal._sandbox.activity.touchUser, {
        kind: "session",
        entityId: String(taskSessionId),
        source: "chat",
      });
      await t.action(internal.sandboxIdlePause.run, {});
      expect(await sessionStatus(t, sessionId)).toBe("stopping");
      expect(await sessionStatus(t, taskSessionId)).toBe("active");
    },
    TIMEOUT_MS,
  );

  test(
    "on: an hours-idle session and task are moved to stopping with their sandbox ids kept",
    async () => {
      const { t, sessionId, taskSessionId } = await fixture();
      await setMode(t, "on");
      await t.action(internal.sandboxIdlePause.run, {});
      expect(await sessionStatus(t, sessionId)).toBe("stopping");
      expect(await sessionStatus(t, taskSessionId)).toBe("stopping");
      const taskSession = await t.run((ctx) => ctx.db.get(taskSessionId));
      expect(taskSession?.sandboxId).toBe("sbx-task");
    },
    TIMEOUT_MS,
  );

  test(
    "a recent interaction holds the sandbox even when the agent finished long ago",
    async () => {
      const { t, sessionId } = await fixture();
      await setMode(t, "on");
      await t.mutation(internal._sandbox.activity.touchUser, {
        kind: "session",
        entityId: String(sessionId),
        source: "chat",
      });
      await t.action(internal.sandboxIdlePause.run, {});
      expect(await sessionStatus(t, sessionId)).toBe("active");
    },
    TIMEOUT_MS,
  );

  test(
    "an open turn makes a session busy, however idle its timestamps look",
    async () => {
      const { t, sessionId, repoId } = await fixture();
      await setMode(t, "on");
      await t.run(async (ctx) => {
        await ctx.db.insert("turns", {
          entityId: sessionId,
          streamingEntityId: String(sessionId),
          state: "running",
          open: true,
          turnStartedAt: Date.now(),
          leaseExpiresAt: Date.now() + 60_000,
          leaseGeneration: 1,
          model: "claude:sonnet",
          repoId,
        });
      });
      const candidate = await t.query(
        internal.sandboxIdlePause.inspectCandidate,
        { kind: "session", entityId: String(sessionId) },
      );
      expect(candidate?.busy).toBe(true);
      await t.action(internal.sandboxIdlePause.run, {});
      expect(await sessionStatus(t, sessionId)).toBe("active");
    },
    TIMEOUT_MS,
  );

  test(
    "a fresh streaming row makes a session busy",
    async () => {
      const { t, sessionId } = await fixture();
      await setMode(t, "on");
      await t.run(async (ctx) => {
        await ctx.db.insert("streamingActivity", {
          entityId: String(sessionId),
          currentActivity: "[]",
        });
      });
      const candidate = await t.query(
        internal.sandboxIdlePause.inspectCandidate,
        { kind: "session", entityId: String(sessionId) },
      );
      expect(candidate?.busy).toBe(true);
      await t.action(internal.sandboxIdlePause.run, {});
      expect(await sessionStatus(t, sessionId)).toBe("active");
    },
    TIMEOUT_MS,
  );

  test(
    "the pause mutation re-checks busy state and refuses when a turn appeared",
    async () => {
      const { t, sessionId, repoId } = await fixture();
      await setMode(t, "on");
      await t.run(async (ctx) => {
        await ctx.db.insert("turns", {
          entityId: sessionId,
          streamingEntityId: String(sessionId),
          state: "running",
          open: true,
          turnStartedAt: Date.now(),
          leaseExpiresAt: Date.now() + 60_000,
          leaseGeneration: 1,
          model: "claude:sonnet",
          repoId,
        });
      });
      const paused = await t.mutation(internal.sandboxIdlePause.pause, {
        kind: "session",
        entityId: String(sessionId),
      });
      expect(paused).toBe(false);
      expect(await sessionStatus(t, sessionId)).toBe("active");
    },
    TIMEOUT_MS,
  );

  for (const [change, arrive] of [
    [
      "a person opens the tab",
      (f: Fixture) =>
        f.t.run(async (ctx) => {
          await new Presence(components.presence).heartbeat(
            ctx,
            sandboxPresenceRoomId(String(f.sessionId)),
            String(f.userId),
            "tab",
            10_000,
          );
        }),
    ],
    [
      "a person uses the sandbox",
      (f: Fixture) =>
        f.t.mutation(internal._sandbox.activity.touchUser, {
          kind: "session",
          entityId: String(f.sessionId),
          source: "terminal",
        }),
    ],
    ["an admin switches the setting off", (f: Fixture) => setMode(f.t, "off")],
  ] as const) {
    test(
      `the pause mutation refuses when ${change} after the sweep read it`,
      async () => {
        const f = await fixture();
        await arrive(f);
        const paused = await f.t.mutation(internal.sandboxIdlePause.pause, {
          kind: "session",
          entityId: String(f.sessionId),
        });
        expect(paused).toBe(false);
        expect(await sessionStatus(f.t, f.sessionId)).toBe("active");
      },
      TIMEOUT_MS,
    );
  }

  test(
    "a paused stop settles with the idle divider, not the generic one",
    async () => {
      const { t, taskSessionId } = await fixture();
      await setMode(t, "on");
      const paused = await t.mutation(internal.sandboxIdlePause.pause, {
        kind: "session",
        entityId: String(taskSessionId),
      });
      expect(paused).toBe(true);
      await t.mutation(internal._sessions.sandbox.markSandboxClosed, {
        sessionId: taskSessionId,
        stopReason: { kind: "idle", idleMinutes: 42 },
      });
      expect(await sessionStatus(t, taskSessionId)).toBe("closed");
      const alerts = await t.run(async (ctx) =>
        (await ctx.db.query("messages").collect()).map((m) => m.content),
      );
      expect(alerts).toContain(sandboxPausedAlertText(42));
    },
    TIMEOUT_MS,
  );

  test(
    "a manual stop still settles with the plain divider",
    async () => {
      const { t, taskSessionId } = await fixture();
      await t.run(async (ctx) => {
        await ctx.db.patch(taskSessionId, { status: "stopping" });
      });
      await t.mutation(internal._sessions.sandbox.markSandboxClosed, {
        sessionId: taskSessionId,
      });
      const alerts = await t.run(async (ctx) =>
        (await ctx.db.query("messages").collect()).map((m) => m.content),
      );
      expect(alerts).toContain("Sandbox stopped");
    },
    TIMEOUT_MS,
  );
});

describe("pause scheduled for the exact deadline", () => {
  const MIN = 60_000;
  const NOW = 1_800_000_000_000;
  const DEADLINE = NOW + 2 * MIN;

  beforeEach(() => {
    vi.useFakeTimers({ now: NOW });
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  async function sweptTwoMinutesBeforeDeadline(source: "chat" | "viewing") {
    const f = await fixture();
    await setMode(f.t, "on");
    await f.t.run(async (ctx) => {
      for (const id of [f.sessionId, f.taskSessionId]) {
        await ctx.db.insert("sandboxActivity", {
          kind: "session",
          entityId: String(id),
          lastUserActivityAt: DEADLINE - 20 * MIN,
          lastUserActivitySource: source,
        });
      }
    });
    await f.t.action(internal.sandboxIdlePause.run, {});
    return f;
  }

  async function advanceTo(t: Fixture["t"], time: number) {
    vi.advanceTimersByTime(time - Date.now());
    await t.finishInProgressScheduledFunctions();
  }

  test(
    "pauses at the deadline and not before, and a second schedule changes nothing",
    async () => {
      const f = await sweptTwoMinutesBeforeDeadline("chat");
      await f.t.action(internal.sandboxIdlePause.run, {});
      await advanceTo(f.t, DEADLINE - 1);
      expect(await sessionStatus(f.t, f.sessionId)).toBe("active");
      await advanceTo(f.t, DEADLINE);
      expect(await sessionStatus(f.t, f.sessionId)).toBe("stopping");
      const stops = await f.t.run(async (ctx) =>
        (await ctx.db.system.query("_scheduled_functions").collect()).filter(
          (job) => job.name.includes("finalizeStopSandbox"),
        ),
      );
      expect(stops).toHaveLength(2);
    },
    TIMEOUT_MS,
  );

  test(
    "activity after scheduling cancels only that sandbox's pause",
    async () => {
      const f = await sweptTwoMinutesBeforeDeadline("chat");
      await advanceTo(f.t, DEADLINE - MIN);
      await f.t.mutation(internal._sandbox.activity.touchUser, {
        kind: "session",
        entityId: String(f.sessionId),
        source: "terminal",
      });
      await advanceTo(f.t, DEADLINE);
      expect(await sessionStatus(f.t, f.sessionId)).toBe("active");
      expect(await sessionStatus(f.t, f.taskSessionId)).toBe("stopping");
    },
    TIMEOUT_MS,
  );

  test(
    "a sandbox last kept awake by a viewer waits for the next sweep",
    async () => {
      const f = await sweptTwoMinutesBeforeDeadline("viewing");
      await advanceTo(f.t, DEADLINE);
      expect(await sessionStatus(f.t, f.sessionId)).toBe("active");
      await f.t.action(internal.sandboxIdlePause.run, {});
      expect(await sessionStatus(f.t, f.sessionId)).toBe("stopping");
    },
    TIMEOUT_MS,
  );

  test(
    "switching the setting off after scheduling stops nothing",
    async () => {
      const f = await sweptTwoMinutesBeforeDeadline("chat");
      await f.t.mutation(internal.sandboxIdlePause.switchOffInternal, {});
      await advanceTo(f.t, DEADLINE);
      expect(await sessionStatus(f.t, f.sessionId)).toBe("active");
      expect(await sessionStatus(f.t, f.taskSessionId)).toBe("active");
    },
    TIMEOUT_MS,
  );
});

describe("idle pause with a queued message", () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ["setTimeout"] });
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  const QUEUED_AT = Date.now() - 2 * HOUR;

  async function queueFixture(
    setup: (
      ctx: MutationCtx,
      chatId: Id<"sessionChats">,
      userId: Id<"users">,
    ) => Promise<unknown>,
  ) {
    const f = await fixture();
    const chatId = await f.t.run(async (ctx) => {
      const chatId = await ctx.db.insert("sessionChats", {
        sessionId: f.sessionId,
        repoId: f.repoId,
        userId: f.userId,
      });
      await ctx.db.insert("queuedMessages", {
        parentId: chatId,
        content: "and also rename the button",
        createdAt: QUEUED_AT,
        order: QUEUED_AT,
        userId: f.userId,
        model: "claude:sonnet",
      });
      await setup(ctx, chatId, f.userId);
      return chatId;
    });
    return { ...f, chatId };
  }

  test(
    "a queue held by Stop pauses, and the drain after the stop leaves it closed",
    async () => {
      const f = await queueFixture((ctx, chatId) =>
        ctx.db.patch(chatId, { queueHeldAt: QUEUED_AT + 1 }),
      );
      await f.t.action(internal.sandboxIdlePause.run, {});
      expect(await sessionStatus(f.t, f.sessionId)).toBe("stopping");
      await f.t.mutation(internal._sessions.sandbox.markSandboxClosed, {
        sessionId: f.sessionId,
        stopReason: { kind: "idle", idleMinutes: 120 },
      });
      await f.t.mutation(internal._queues.helpers.drainQueueQuietly, {
        parentId: f.chatId,
      });
      expect(await sessionStatus(f.t, f.sessionId)).toBe("closed");
      const queued = await f.t.run((ctx) =>
        ctx.db.query("queuedMessages").collect(),
      );
      expect(queued).toHaveLength(1);
      expect(
        await f.t.query(internal.sandboxIdlePause.listLeakedSandboxes, {
          sandboxIds: ["sbx-session"],
        }),
      ).toEqual([{ sandboxId: "sbx-session", repoId: f.repoId }]);
    },
    TIMEOUT_MS,
  );

  test(
    "a queue behind an open question stays awake, because the pause alert would close the question and run the queue",
    async () => {
      const f = await queueFixture((ctx, chatId) =>
        ctx.db.insert("messages", {
          parentId: chatId,
          role: "assistant",
          content: "Which one?",
          timestamp: QUEUED_AT,
          finishedAt: QUEUED_AT + 1,
          pendingQuestion: JSON.stringify({ questions: [] }),
        }),
      );
      await f.t.action(internal.sandboxIdlePause.run, {});
      expect(await sessionStatus(f.t, f.sessionId)).toBe("active");
    },
    TIMEOUT_MS,
  );

  test(
    "a message queued after the hold keeps the sandbox awake",
    async () => {
      const f = await queueFixture(async (ctx, chatId, userId) => {
        await ctx.db.patch(chatId, { queueHeldAt: QUEUED_AT + 1 });
        await ctx.db.insert("queuedMessages", {
          parentId: chatId,
          content: "run the tests",
          createdAt: QUEUED_AT + 2,
          order: QUEUED_AT + 2,
          userId,
          model: "claude:sonnet",
        });
      });
      await f.t.action(internal.sandboxIdlePause.run, {});
      expect(await sessionStatus(f.t, f.sessionId)).toBe("active");
    },
    TIMEOUT_MS,
  );

  test(
    "the usage limit is checked on the message that runs next, not on a held one before it",
    async () => {
      const f = await queueFixture(async (ctx, chatId, userId) => {
        await ctx.db.insert("messages", {
          parentId: chatId,
          role: "user",
          content: "fix the header",
          timestamp: QUEUED_AT,
          model: "claude:sonnet",
        });
        await ctx.db.insert("messages", {
          parentId: chatId,
          role: "assistant",
          content: "Error: session limit",
          timestamp: QUEUED_AT,
          finishedAt: QUEUED_AT,
          errorType: "rate_limit",
          limitResetAt: Date.now() + HOUR,
        });
        await ctx.db.patch(chatId, { queueHeldAt: QUEUED_AT + 1 });
        await ctx.db.insert("queuedMessages", {
          parentId: chatId,
          content: "run the tests",
          createdAt: QUEUED_AT + 2,
          order: QUEUED_AT + 2,
          userId,
          model: "codex:gpt-5.6",
        });
      });
      await f.t.action(internal.sandboxIdlePause.run, {});
      expect(await sessionStatus(f.t, f.sessionId)).toBe("active");
    },
    TIMEOUT_MS,
  );
});

describe("sandbox owner state (leak sweep)", () => {
  test(
    "closed and idle is a leak; active, stopping, busy and unowned are not",
    async () => {
      const { t, sessionId, taskSessionId, repoId } = await fixture();
      const state = (sandboxId: string) =>
        t.query(internal.sandboxIdlePause.getSandboxOwnerState, { sandboxId });

      expect(await state("sbx-session")).toBe("wanted");
      expect(await state("sbx-unknown")).toBe("unknown");

      await t.run(async (ctx) => {
        await ctx.db.patch(sessionId, { status: "stopping" });
        await ctx.db.patch(taskSessionId, { status: "closed" });
        await ctx.db.insert("turns", {
          entityId: taskSessionId,
          sessionId: taskSessionId,
          streamingEntityId: String(taskSessionId),
          taskRun: { mode: "implementation" },
          state: "running",
          open: true,
          turnStartedAt: Date.now(),
          leaseExpiresAt: Date.now() + 60_000,
          leaseGeneration: 1,
          model: "claude:sonnet",
          repoId,
        });
      });
      expect(await state("sbx-session")).toBe("stopping");
      expect(await state("sbx-task")).toBe("wanted");

      await t.run(async (ctx) => {
        await ctx.db.patch(sessionId, { status: "closed" });
        for (const turn of await ctx.db.query("turns").collect()) {
          await ctx.db.patch(turn._id, { open: false, state: "done" });
        }
      });
      const leaked = await t.query(
        internal.sandboxIdlePause.listLeakedSandboxes,
        { sandboxIds: ["sbx-session", "sbx-task", "sbx-unknown"] },
      );
      expect(leaked).toEqual([
        { sandboxId: "sbx-session", repoId },
        { sandboxId: "sbx-task", repoId },
      ]);
    },
    TIMEOUT_MS,
  );

  test(
    "an automation run VM is wanted only through its agent grace",
    async () => {
      const { t, repoId, userId } = await fixture();
      await setMode(t, "on");
      const now = Date.now();
      const runId = await t.run(async (ctx) => {
        const automationId = await ctx.db.insert("automations", {
          repoId,
          title: "Nightly audit",
          description: "Audit the repo",
          cronSchedule: "",
          enabled: true,
          createdBy: userId,
          createdAt: now - 3 * HOUR,
          updatedAt: now - 3 * HOUR,
        });
        const runId = await ctx.db.insert("automationRuns", {
          automationId,
          repoId,
          status: "running",
          startedAt: now - 3 * HOUR,
          acknowledged: false,
          sandboxId: "sbx-run",
        });
        await ctx.db.insert("turns", {
          entityId: runId,
          streamingEntityId: String(runId),
          state: "done",
          open: false,
          turnStartedAt: now - 2 * 60_000,
          finishedAt: now - 60_000,
          leaseExpiresAt: now,
          leaseGeneration: 1,
          model: "claude:sonnet",
          repoId,
        });
        return runId;
      });
      const state = () =>
        t.query(internal.sandboxIdlePause.getSandboxOwnerState, {
          sandboxId: "sbx-run",
        });

      expect(await state()).toBe("wanted");

      await t.run(async (ctx) => {
        for (const turn of await ctx.db.query("turns").collect()) {
          await ctx.db.patch(turn._id, { finishedAt: now - HOUR });
        }
        await ctx.db.patch(runId, { activeWorkflowId: "stale-workflow" });
      });
      expect(await state()).toBe("closed");
      expect(
        await t.query(internal.sandboxIdlePause.listLeakedSandboxes, {
          sandboxIds: ["sbx-run"],
        }),
      ).toEqual([{ sandboxId: "sbx-run", repoId }]);
    },
    TIMEOUT_MS,
  );

  test(
    "a shared VM is a leak only once every owner is closed",
    async () => {
      const { t, sessionId, taskSessionId } = await fixture();
      const leaked = () =>
        t.query(internal.sandboxIdlePause.listLeakedSandboxes, {
          sandboxIds: ["sbx-session"],
        });

      await t.run(async (ctx) => {
        await ctx.db.patch(sessionId, { status: "closed" });
        await ctx.db.patch(taskSessionId, { sandboxId: "sbx-session" });
      });
      expect(
        await t.query(internal.sandboxIdlePause.getSandboxOwnerState, {
          sandboxId: "sbx-session",
        }),
      ).toBe("wanted");
      expect(await leaked()).toEqual([]);

      await t.run(async (ctx) => {
        await ctx.db.patch(taskSessionId, { status: "closed" });
      });
      expect((await leaked()).map((row) => row.sandboxId)).toEqual([
        "sbx-session",
      ]);
    },
    TIMEOUT_MS,
  );
});
