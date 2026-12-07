import { convexTest } from "convex-test";
import { afterEach, beforeEach, describe, expect, test, vi } from "bun:test";
import { api } from "../convex/_generated/api";
import schema from "../convex/schema";
import { ensureSessionTask } from "../convex/_sessions/sessionTask";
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
    const sessionId = await ctx.db.insert("sessions", {
      repoId,
      userId,
      createdBy: userId,
      title: "Fix the login bug",
      owner: { kind: "standalone" },
      status: "closed",
      numId: 42,
      prState: "merged",
    });
    return { userId, repoId, sessionId };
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
    "a standalone session gets one task record that follows its archive and opens its page",
    async () => {
      const { t, asUser, sessionId } = await fixture();
      const taskId = await t.run(async (ctx) => {
        const session = await ctx.db.get(sessionId);
        if (!session) throw new Error("missing session");
        const first = await ensureSessionTask(ctx, session, "code_review");
        const linked = await ctx.db.get(sessionId);
        if (!linked) throw new Error("missing session");
        const again = await ensureSessionTask(ctx, linked, "todo");
        expect(again).toEqual(first);
        return first;
      });
      if (taskId === null) throw new Error("no task record");

      expect(await t.run((ctx) => ctx.db.get(taskId))).toMatchObject({
        title: "Fix the login bug",
        status: "code_review",
      });
      expect(await asUser.query(api.agentTasks.sessionPage, { taskId })).toEqual({
        numId: 42,
        isSessionRecord: true,
      });

      await t.run(async (ctx) => {
        const session = await ctx.db.get(sessionId);
        if (session) await archiveSession(ctx, session);
      });
      const archived = await t.run((ctx) => ctx.db.get(taskId));
      expect(archived?.status).toBe("done");
      expect(archived?.archivedAt).toEqual(expect.any(Number));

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
      const { t, asUser, sessionId } = await fixture();
      const taskId = await t.run(async (ctx) => {
        const session = await ctx.db.get(sessionId);
        return session ? await ensureSessionTask(ctx, session, "code_review") : null;
      });
      if (taskId === null) throw new Error("no task record");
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
});
