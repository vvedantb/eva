import { convexTest } from "convex-test";
import { afterEach, beforeEach, describe, expect, test, vi } from "bun:test";
import { api } from "../convex/_generated/api";
import schema from "../convex/schema";
import { SANDBOX_HELD_ERROR } from "../convex/_sessions/stop";
import { modules } from "./_helpers/convexModules";
import { insertCoordinatorSession, insertProjectSession } from "./_helpers/sessions";

const TIMEOUT_MS = 30_000;
const CLERK_ID = "clerk|stop-owner";

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["setTimeout"] });
});
afterEach(() => {
  vi.useRealTimers();
});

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
    const projectId = await ctx.db.insert("projects", {
      repoId,
      userId,
      title: "Billing revamp",
      rawInput: "revamp billing",
      numId: 1,
      updatedAt: 0,
    });
    const sessionId = await insertCoordinatorSession(ctx.db, {
      projectId,
      repoId,
      userId,
      title: "Billing revamp",
      status: "active",
      sandboxId: "sbx_project",
    });
    const taskSessionId = await insertProjectSession(ctx.db, {
      projectId,
      repoId,
      userId,
      title: "Split invoices",
      workStatus: "in_progress",
      status: "active",
      sandboxId: "sbx_task",
      numId: 2,
    });
    const emptyProjectId = await ctx.db.insert("projects", {
      repoId,
      userId,
      title: "Not started",
      rawInput: "not started",
      numId: 3,
      updatedAt: 0,
    });
    return { userId, repoId, projectId, sessionId, taskSessionId, emptyProjectId };
  });
  return { t, asUser: t.withIdentity({ subject: CLERK_ID }), ...ids };
}

describe("stopWorkSandbox", () => {
  test(
    "refuses while a task's run has its turn open on the session",
    async () => {
      const f = await fixture();
      await f.t.run(async (ctx) => {
        await ctx.db.insert("turns", {
          entityId: f.taskSessionId,
          sessionId: f.taskSessionId,
          streamingEntityId: String(f.taskSessionId),
          taskRun: { mode: "implementation" },
          state: "running",
          open: true,
          turnStartedAt: Date.now(),
          leaseExpiresAt: Date.now() + 120_000,
          leaseGeneration: 1,
          model: "claude:sonnet",
          repoId: f.repoId,
          workflowId: "wf_task_run",
        });
      });
      await expect(
        f.asUser.mutation(api.sessions.stopWorkSandbox, {
          target: { sessionId: f.taskSessionId },
        }),
      ).rejects.toThrow(SANDBOX_HELD_ERROR);
    },
    TIMEOUT_MS,
  );

  test(
    "never creates a coordinator session (the web Stop used to)",
    async () => {
      const f = await fixture();
      expect(
        await f.asUser.mutation(api.sessions.stopWorkSandbox, {
          target: { projectId: f.emptyProjectId },
        }),
      ).toBeNull();
      const coordinator = await f.t.run(async (ctx) =>
        ctx.db
          .query("sessions")
          .withIndex("by_coordinator_of", (q) => q.eq("coordinatorOf", f.emptyProjectId))
          .first(),
      );
      expect(coordinator).toBeNull();
    },
    TIMEOUT_MS,
  );
});
