import { convexTest } from "convex-test";
import { afterEach, beforeEach, describe, expect, test, vi } from "bun:test";
import { api } from "../convex/_generated/api";
import schema from "../convex/schema";
import { insertSessionTask } from "../convex/_sessions/sessionTask";
import { recordPullRequest } from "../convex/_pullRequests/store";
import { archiveSession, unarchiveSession } from "../convex/_sessions/archive";
import { modules } from "./_helpers/convexModules";

const TIMEOUT_MS = 30_000;
const CLERK_ID = "clerk|session-task-records";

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
    const taskId = await insertSessionTask(ctx, {
      title: "Fix the login bug",
      repoId,
      createdBy: userId,
      status: "code_review",
    });
    const sessionId = await ctx.db.insert("sessions", {
      repoId,
      userId,
      createdBy: userId,
      title: "Fix the login bug",
      owner: { kind: "standalone", taskId },
      status: "closed",
      numId: 42,
      prState: "merged",
    });
    return { userId, repoId, sessionId, taskId };
  });
  return { t, asUser: t.withIdentity({ subject: CLERK_ID }), ...ids };
}

describe("session task records", () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  test(
    "a session's task record turns Done on archive, stays on the Board and opens its page",
    async () => {
      const { t, asUser, sessionId, taskId } = await fixture();
      const task = await t.run((ctx) => ctx.db.get(taskId));
      expect(task).toMatchObject({
        title: "Fix the login bug",
        status: "code_review",
      });
      const taskNumId = task?.numId ?? -1;
      expect(
        await asUser.query(api.agentTasks.sessionPageByNumId, {
          owner: "vvedantb",
          name: "eva",
          numId: taskNumId,
        }),
      ).toEqual({ sessionId, numId: 42, isSessionRecord: true });

      await t.run(async (ctx) => {
        const session = await ctx.db.get(sessionId);
        if (session) await archiveSession(ctx, session);
      });
      const archived = await t.run((ctx) => ctx.db.get(taskId));
      expect(archived?.status).toBe("done");
      expect(archived?.archivedAt).toBeUndefined();

      await t.run((ctx) => unarchiveSession(ctx, sessionId, { touch: false }));
      const live = await t.run((ctx) => ctx.db.get(taskId));
      expect(live?.status).toBe("in_progress");
      expect(live?.archivedAt).toBeUndefined();
    },
    TIMEOUT_MS,
  );

  test(
    "renaming a session renames its task record",
    async () => {
      const { asUser, t, sessionId, taskId } = await fixture();
      await asUser.mutation(api.sessions.update, {
        id: sessionId,
        title: "Fix the sign-in bug",
      });
      expect((await t.run((ctx) => ctx.db.get(taskId)))?.title).toBe(
        "Fix the sign-in bug",
      );
    },
    TIMEOUT_MS,
  );

  test(
    "a session's PR shows on its task record",
    async () => {
      const { t, repoId, sessionId, taskId } = await fixture();
      await t.run((ctx) =>
        recordPullRequest(ctx, {
          owner: { kind: "session", sessionId },
          repoId,
          prUrl: "https://github.com/vvedantb/eva/pull/7",
          state: "open",
          primary: true,
          origin: "eva",
        }),
      );
      expect(await t.run((ctx) => ctx.db.get(taskId))).toMatchObject({
        prUrl: "https://github.com/vvedantb/eva/pull/7",
        prState: "open",
        prCount: 1,
      });
    },
    TIMEOUT_MS,
  );

  test(
    "deleting a session's card deletes the session, and Undo brings both back",
    async () => {
      const { t, asUser, sessionId, taskId } = await fixture();
      await asUser.mutation(api.agentTasks.archive, { id: taskId });
      const [deletedTask, deletedSession] = await t.run((ctx) =>
        Promise.all([ctx.db.get(taskId), ctx.db.get(sessionId)]),
      );
      expect(deletedTask?.archivedAt).toEqual(expect.any(Number));
      expect(deletedTask?.status).toBe("code_review");
      expect(deletedSession?.deletedAt).toEqual(expect.any(Number));

      await asUser.mutation(api.agentTasks.unarchive, { id: taskId });
      const [task, session] = await t.run((ctx) =>
        Promise.all([ctx.db.get(taskId), ctx.db.get(sessionId)]),
      );
      expect(task?.archivedAt).toBeUndefined();
      expect(task?.status).toBe("code_review");
      expect(session?.deletedAt).toBeUndefined();
      expect(session?.archive).toBeUndefined();
    },
    TIMEOUT_MS,
  );
});
