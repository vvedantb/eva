import { convexTest } from "convex-test";
import { afterEach, beforeEach, describe, expect, jest, test } from "bun:test";
import { api, internal } from "../convex/_generated/api";
import schema from "../convex/schema";
import { DEFAULT_AI_MODEL } from "../convex/validators";
import { closeTurn, openSessionChatTurn } from "../convex/_chat/turnStore";
import { SANDBOX_DELETE_GRACE_MS } from "../convex/_sandbox/vercelSnapshotOptions";
import { modules } from "./_helpers/convexModules";

const TIMEOUT_MS = 30_000;
const CLERK_ID = "clerk|finished-task-sandbox";

async function fixture(options: { disableAutoArchive?: boolean } = {}) {
  const t = convexTest(schema, modules);
  const ids = await t.run(async (ctx) => {
    const userId = await ctx.db.insert("users", {
      clerkId: CLERK_ID,
      ...(options.disableAutoArchive
        ? { experimentalFlags: { disableAutoArchive: true } }
        : {}),
    });
    const repoId = await ctx.db.insert("githubRepos", {
      owner: "vvedantb",
      name: "eva",
      installationId: 1,
      connectedBy: userId,
    });
    const now = Date.now();
    const taskId = await ctx.db.insert("agentTasks", {
      repoId,
      title: "Quick task",
      status: "code_review",
      numId: 1,
      createdAt: now,
      updatedAt: now,
      createdBy: userId,
    });
    return { userId, repoId, taskId };
  });
  const asUser = t.withIdentity({ subject: CLERK_ID });
  const { sessionId, chatId } = await asUser.mutation(api.sessions.ensureOwned, {
    owner: { kind: "task", taskId: ids.taskId },
  });
  // A stopped sandbox, as after an idle pause: the delete only runs on one.
  await t.run((ctx) =>
    ctx.db.patch(sessionId, { sandboxId: "sbx_finished", status: "closed" }),
  );
  return { t, asUser, sessionId, chatId, ...ids };
}

describe("a finished task's sandbox", () => {
  beforeEach(() => {
    jest.useFakeTimers();
  });
  afterEach(() => {
    jest.useRealTimers();
  });

  test(
    "Done keeps the status and schedules the sandbox delete; reopening before the grace cancels it",
    async () => {
      const f = await fixture();
      await f.asUser.mutation(api.agentTasks.updateStatus, {
        id: f.taskId,
        status: "done",
      });
      const task = await f.t.run((ctx) => ctx.db.get(f.taskId));
      expect(task?.status).toBe("done");
      expect(task?.archivedAt).toBeUndefined();
      const retired = await f.t.run((ctx) => ctx.db.get(f.sessionId));
      expect(retired?.archive?.sandboxDeleteAfter).toBeDefined();

      await f.asUser.mutation(api.agentTasks.updateStatus, {
        id: f.taskId,
        status: "in_progress",
      });
      jest.setSystemTime(Date.now() + SANDBOX_DELETE_GRACE_MS + 1);
      await f.t.mutation(internal.sandboxCleanup.maybeDeleteSessionSandbox, {
        sessionId: f.sessionId,
      });
      const kept = await f.t.run((ctx) => ctx.db.get(f.sessionId));
      expect(kept?.archive).toBeUndefined();
      expect(kept?.sandboxId).toBe("sbx_finished");
    },
    TIMEOUT_MS,
  );

  test(
    "after the grace a finished task's sandbox is deleted",
    async () => {
      const f = await fixture();
      await f.asUser.mutation(api.agentTasks.updateStatus, {
        id: f.taskId,
        status: "cancelled",
      });
      jest.setSystemTime(Date.now() + SANDBOX_DELETE_GRACE_MS + 1);
      await f.t.mutation(internal.sandboxCleanup.maybeDeleteSessionSandbox, {
        sessionId: f.sessionId,
      });
      const session = await f.t.run((ctx) => ctx.db.get(f.sessionId));
      expect(session?.sandboxId).toBeUndefined();
      const task = await f.t.run((ctx) => ctx.db.get(f.taskId));
      expect(task?.status).toBe("cancelled");
    },
    TIMEOUT_MS,
  );

  test(
    "an owner who turned off automatic archiving keeps the sandbox",
    async () => {
      const f = await fixture({ disableAutoArchive: true });
      await f.asUser.mutation(api.agentTasks.updateStatus, {
        id: f.taskId,
        status: "done",
      });
      const session = await f.t.run((ctx) => ctx.db.get(f.sessionId));
      expect(session?.archive).toBeUndefined();
    },
    TIMEOUT_MS,
  );

  test(
    "a message in a Done task holds off the delete while it runs and restarts the grace after",
    async () => {
      const f = await fixture();
      await f.asUser.mutation(api.agentTasks.updateStatus, {
        id: f.taskId,
        status: "done",
      });
      const turnId = await f.t.run((ctx) =>
        openSessionChatTurn(ctx, {
          chatId: f.chatId,
          sessionId: f.sessionId,
          streamingEntityId: String(f.chatId),
          model: DEFAULT_AI_MODEL,
          repoId: f.repoId,
        }),
      );
      const held = await f.t.run((ctx) => ctx.db.get(f.sessionId));
      expect(held?.archive).toBeUndefined();

      const closedAt = Date.now() + 60_000;
      jest.setSystemTime(closedAt);
      await f.t.run(async (ctx) => {
        const turn = await ctx.db.get(turnId);
        if (turn) await closeTurn(ctx, turn, "done");
      });
      const released = await f.t.run((ctx) => ctx.db.get(f.sessionId));
      expect(released?.archive?.sandboxDeleteAfter).toBe(
        closedAt + SANDBOX_DELETE_GRACE_MS,
      );
      const task = await f.t.run((ctx) => ctx.db.get(f.taskId));
      expect(task?.status).toBe("done");
    },
    TIMEOUT_MS,
  );
});
