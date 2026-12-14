import { convexTest } from "convex-test";
import { afterEach, beforeEach, describe, expect, test, vi } from "bun:test";
import { api, internal } from "../convex/_generated/api";
import type { Doc, Id } from "../convex/_generated/dataModel";
import schema from "../convex/schema";
import { modules } from "./_helpers/convexModules";
import { insertStandaloneSession } from "../convex/_sessions/sessionTask";
import { openSessionChatTurn } from "../convex/_chat/turnStore";

const TIMEOUT_MS = 30_000;
const CLERK_ID = "clerk|lifecycle-owner";

beforeEach(() => {
  vi.useFakeTimers();
});
afterEach(() => {
  vi.useRealTimers();
});

async function fixture(
  session: Partial<Omit<Doc<"sessions">, "_id" | "_creationTime" | "owner">>,
) {
  const t = convexTest(schema, modules);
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
      title: "Lifecycle",
      status: "active",
      sandboxId: "sbx-1",
      ...session,
    });
    const chatId = await ctx.db.insert("sessionChats", {
      sessionId,
      repoId,
      userId,
    });
    return { userId, repoId, sessionId, chatId };
  });
  return { t, asUser: t.withIdentity({ subject: CLERK_ID }), ...ids };
}

type TestConvex = Awaited<ReturnType<typeof fixture>>["t"];

function readSession(t: TestConvex, sessionId: Id<"sessions">) {
  return t.run((ctx) => ctx.db.get(sessionId));
}

function scheduledNamed(t: TestConvex, name: string) {
  return t.run(async (ctx) => {
    const rows = await ctx.db.system.query("_scheduled_functions").collect();
    return rows.filter((row) => row.name.includes(name));
  });
}

describe("session sandbox lifecycle", () => {
  test(
    "S1: Mark done leaves the stop to settle the session",
    async () => {
      const f = await fixture({});
      const processId = await f.t.run((ctx) =>
        ctx.db.insert("backgroundProcesses", {
          sessionId: f.sessionId,
          key: "dev",
          command: "pnpm dev",
          status: "running",
          startedAt: Date.now(),
        }),
      );

      await f.asUser.mutation(api.sessions.markDone, { id: f.sessionId });
      expect((await readSession(f.t, f.sessionId))?.status).toBe("stopping");

      await f.t.mutation(internal._sessions.sandbox.markSandboxClosed, {
        sessionId: f.sessionId,
      });
      const process = await f.t.run((ctx) => ctx.db.get(processId));
      expect(process?.status).toBe("exited");
      const session = await readSession(f.t, f.sessionId);
      expect(session?.status).toBe("closed");
      expect(session?.archive).toBeDefined();
    },
    TIMEOUT_MS,
  );

  test(
    "S3: a stalled turn on an old VM does not close the newer VM",
    async () => {
      const f = await fixture({ sandboxId: "sbx-new" });
      const turnId = await f.t.run(async (ctx) => {
        const placeholderMessageId = await ctx.db.insert("messages", {
          parentId: f.chatId,
          role: "assistant",
          content: "",
          timestamp: Date.now(),
        });
        const id = await openSessionChatTurn(ctx, {
          chatId: f.chatId,
          sessionId: f.sessionId,
          streamingEntityId: String(f.chatId),
          placeholderMessageId,
          prompt: "hi",
          model: "claude:sonnet",
          sandboxId: "sbx-old",
          repoId: f.repoId,
        });
        await ctx.db.patch(id, {
          workflowId: "wf_old",
          state: "running",
          leaseExpiresAt: Date.now() - 1,
        });
        return id;
      });

      await f.t.mutation(internal.turns.finalizeExpired, {
        turnId,
        cause: "sandbox_stopped",
      });

      const session = await readSession(f.t, f.sessionId);
      expect(session?.status).toBe("active");
      expect(session?.sandboxId).toBe("sbx-new");
    },
    TIMEOUT_MS,
  );

  test(
    "S4: the turn-ended drain wakes a sleeping sandbox instead of starting a turn",
    async () => {
      const f = await fixture({ status: "closed" });
      await f.t.run((ctx) =>
        ctx.db.insert("queuedMessages", {
          parentId: f.chatId,
          content: "next",
          createdAt: Date.now(),
          order: Date.now(),
          userId: f.userId,
          model: "claude:sonnet",
        }),
      );

      await f.t.mutation(internal._queues.helpers.drainQueueAfterBackgroundAgents, {
        parentId: f.chatId,
      });

      const session = await readSession(f.t, f.sessionId);
      expect(session?.status).toBe("starting");
      const queued = await f.t.run((ctx) =>
        ctx.db
          .query("queuedMessages")
          .withIndex("by_parent_and_order", (q) => q.eq("parentId", f.chatId))
          .collect(),
      );
      expect(queued.length).toBe(1);
    },
    TIMEOUT_MS,
  );

  test(
    "S4: a turn's late closed→active flip does not revive an archived session",
    async () => {
      const f = await fixture({
        status: "closed",
        archive: { archivedAt: Date.now() },
      });

      await f.t.mutation(internal.sessionWorkflow.clearSessionClosedStatus, {
        sessionId: f.sessionId,
      });

      expect((await readSession(f.t, f.sessionId))?.status).toBe("closed");
    },
    TIMEOUT_MS,
  );

  test(
    "S4: a turn's VM does not replace one a newer Start tracks",
    async () => {
      const f = await fixture({
        status: "active",
        sandboxId: "sbx-start",
        sandboxStartAttempt: 2,
      });

      const tracked = await f.t.mutation(
        internal.sessionWorkflow.updateSandboxId,
        {
          sessionId: f.sessionId,
          sandboxId: "sbx-turn",
          observed: { sandboxId: "sbx-1", startAttempt: 1 },
        },
      );

      expect(tracked).toBe(false);
      expect((await readSession(f.t, f.sessionId))?.sandboxId).toBe(
        "sbx-start",
      );
      expect((await scheduledNamed(f.t, "deleteSandbox")).length).toBe(1);
    },
    TIMEOUT_MS,
  );

  test(
    "S5: the setup gate does not outlive the sandbox stop",
    async () => {
      const f = await fixture({
        status: "starting",
        sandboxId: undefined,
        sandboxStartAttempt: 1,
      });
      await f.t.mutation(internal.sessions.sandboxReady, {
        sessionId: f.sessionId,
        startAttempt: 1,
        sandboxId: "sbx-1",
        branchName: "eva/s",
        isNew: true,
        markSetupPending: true,
      });
      expect((await readSession(f.t, f.sessionId))?.sandboxSetupPending).toBe(
        true,
      );

      await f.t.mutation(internal.sessions.requestStopSandbox, {
        sessionId: f.sessionId,
      });
      await f.t.mutation(internal._sessions.sandbox.markSandboxClosed, {
        sessionId: f.sessionId,
      });

      const session = await readSession(f.t, f.sessionId);
      expect(session?.status).toBe("closed");
      expect(session?.sandboxSetupPending).toBeUndefined();
    },
    TIMEOUT_MS,
  );

  test(
    "S6: an older start's late failure leaves the newer start's gate alone",
    async () => {
      const f = await fixture({
        status: "active",
        sandboxId: "sbx-new",
        sandboxStartAttempt: 2,
        sandboxServicesPending: true,
      });

      await f.t.action(internal.sandbox.startSessionSandbox, {
        sessionId: f.sessionId,
        installationId: 1,
        repoOwner: "vvedantb",
        repoName: "eva",
        branchName: "eva/s",
        baseBranch: "main",
        repoId: f.repoId,
        startAttempt: 1,
      });

      const session = await readSession(f.t, f.sessionId);
      expect(session?.sandboxServicesPending).toBe(true);
      const warnings = await f.t.run((ctx) =>
        ctx.db.query("messages").collect(),
      );
      expect(warnings.filter((m) => m.alertTone === "warning")).toEqual([]);
    },
    TIMEOUT_MS,
  );

  test(
    "S7: stuck-stopping recovery re-arms itself",
    async () => {
      const f = await fixture({});
      await f.t.mutation(internal.sessions.requestStopSandbox, {
        sessionId: f.sessionId,
      });
      expect((await scheduledNamed(f.t, "recoverStuckStopping")).length).toBe(1);

      await f.t.mutation(internal._sessions.sandbox.recoverStuckStopping, {
        sessionId: f.sessionId,
      });

      expect((await scheduledNamed(f.t, "recoverStuckStopping")).length).toBe(2);
    },
    TIMEOUT_MS,
  );
});
