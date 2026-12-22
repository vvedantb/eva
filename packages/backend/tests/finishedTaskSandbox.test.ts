import { convexTest } from "convex-test";
import { afterEach, beforeEach, describe, expect, jest, test } from "bun:test";
import { api, internal } from "../convex/_generated/api";
import schema from "../convex/schema";
import { DEFAULT_AI_MODEL } from "../convex/validators";
import { closeTurn, openSessionChatTurn } from "../convex/_chat/turnStore";
import { SANDBOX_DELETE_GRACE_MS } from "../convex/_sandbox/vercelSnapshotOptions";
import { modules } from "./_helpers/convexModules";
import { insertProjectSession } from "./_helpers/sessions";

const TIMEOUT_MS = 30_000;
const CLERK_ID = "clerk|finished-task-sandbox";

async function fixture() {
  const t = convexTest(schema, modules);
  const ids = await t.run(async (ctx) => {
    const userId = await ctx.db.insert("users", { clerkId: CLERK_ID });
    const repoId = await ctx.db.insert("githubRepos", {
      owner: "vvedantb",
      name: "eva",
      installationId: 1,
      connectedBy: userId,
    });
    const now = Date.now();
    const projectId = await ctx.db.insert("projects", {
      repoId,
      userId,
      title: "Project",
      rawInput: "Project",
      numId: 1,
    });
    const sessionId = await insertProjectSession(ctx.db, {
      repoId,
      userId,
      projectId,
      title: "Project task",
      status: "closed",
      workStatus: "code_review",
      numId: 1,
      createdAt: now,
      updatedAt: now,
      createdBy: userId,
    });
    return { userId, repoId, sessionId };
  });
  const asUser = t.withIdentity({ subject: CLERK_ID });
  const { chatId } = await asUser.mutation(api.sessions.ensureOwned, {
    owner: { kind: "work", sessionId: ids.sessionId },
  });
  const { sessionId } = ids;
  await t.run((ctx) =>
    ctx.db.patch(sessionId, { sandboxId: "sbx_finished", status: "closed" }),
  );
  return { t, asUser, chatId, ...ids };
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
      await f.asUser.mutation(api.sessions.updateStatus, {
        id: f.sessionId,
        status: "done",
      });
      const task = await f.t.run((ctx) => ctx.db.get(f.sessionId));
      expect(task?.workStatus).toBe("done");
      expect(task?.deletedAt).toBeUndefined();
      const retired = await f.t.run((ctx) => ctx.db.get(f.sessionId));
      expect(retired?.archive?.sandboxDeleteAfter).toBeDefined();

      await f.asUser.mutation(api.sessions.updateStatus, {
        id: f.sessionId,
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
      await f.asUser.mutation(api.sessions.updateStatus, {
        id: f.sessionId,
        status: "cancelled",
      });
      jest.setSystemTime(Date.now() + SANDBOX_DELETE_GRACE_MS + 1);
      await f.t.mutation(internal.sandboxCleanup.maybeDeleteSessionSandbox, {
        sessionId: f.sessionId,
      });
      const session = await f.t.run((ctx) => ctx.db.get(f.sessionId));
      expect(session?.sandboxId).toBeUndefined();
      const task = await f.t.run((ctx) => ctx.db.get(f.sessionId));
      expect(task?.workStatus).toBe("cancelled");
    },
    TIMEOUT_MS,
  );

  test(
    "a message in a Done task holds off the delete while it runs and restarts the grace after",
    async () => {
      const f = await fixture();
      await f.asUser.mutation(api.sessions.updateStatus, {
        id: f.sessionId,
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
      const task = await f.t.run((ctx) => ctx.db.get(f.sessionId));
      expect(task?.workStatus).toBe("done");
    },
    TIMEOUT_MS,
  );
});
