import { convexTest } from "convex-test";
import { afterEach, beforeEach, describe, expect, test, vi } from "bun:test";
import { api, internal } from "../convex/_generated/api";
import schema from "../convex/schema";
import type { Id } from "../convex/_generated/dataModel";
import { insertWorkSession } from "../convex/_sessions/work";
import { settleSessionPrs } from "../convex/_agentTasks/settle";
import { recordPullRequest } from "../convex/_pullRequests/store";
import { modules } from "./_helpers/convexModules";

const TIMEOUT_MS = 30_000;
const CLERK_ID = "clerk|work-sessions";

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
      title: "Billing",
      rawInput: "billing",
      numId: 3,
    });
    return { userId, repoId, projectId };
  });
  return { t, asUser: t.withIdentity({ subject: CLERK_ID }), ...ids };
}

type Fixture = Awaited<ReturnType<typeof fixture>>;

async function workWithMergedPr(
  f: Fixture,
  projectId: Id<"projects"> | undefined,
  pr: number,
): Promise<Id<"sessions">> {
  return await f.t.run(async (ctx) => {
    const repo = await ctx.db.get(f.repoId);
    if (!repo) throw new Error("repo not stored");
    const session = await insertWorkSession(ctx, {
      repo,
      createdBy: f.userId,
      title: "Ship it",
      workStatus: "code_review",
      projectId,
    });
    await recordPullRequest(ctx, {
      owner: { kind: "session", sessionId: session._id },
      repoId: f.repoId,
      prUrl: `https://github.com/vvedantb/eva/pull/${pr}`,
      state: "merged",
      primary: true,
      origin: "eva",
      headBranch: session.branchName,
    });
    return session._id;
  });
}

describe("every piece of work is a session", () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  test(
    "a project task made by createAgentTask is a closed session in Todo with no sandbox and no task row",
    async () => {
      const f = await fixture();
      const { sessionId, joinedProject } = await f.t.mutation(
        internal._agentTasks.mutations.createAgentTask,
        {
          userId: f.userId,
          run: false,
          repoId: f.repoId,
          projectId: f.projectId,
          description: "Add an invoice export",
        },
      );
      expect(joinedProject).toBe(true);
      const { session, tasks, chat } = await f.t.run(async (ctx) => ({
        session: await ctx.db.get(sessionId),
        tasks: await ctx.db.query("agentTasks").collect(),
        chat: await ctx.db
          .query("sessionChats")
          .withIndex("by_session", (q) => q.eq("sessionId", sessionId))
          .first(),
      }));
      expect(session).toMatchObject({
        projectId: f.projectId,
        workStatus: "todo",
        status: "closed",
        description: "Add an invoice export",
      });
      expect(session?.sandboxId).toBeUndefined();
      expect(session?.owner).toBeUndefined();
      expect(chat).not.toBeNull();
      expect(tasks).toHaveLength(0);
    },
    TIMEOUT_MS,
  );

  test(
    "a merged PR settles a project session to Done; a standalone session stays as it is",
    async () => {
      const f = await fixture();
      const projectSessionId = await workWithMergedPr(f, f.projectId, 1);
      const standaloneId = await workWithMergedPr(f, undefined, 2);

      const settled = await f.t.run((ctx) => settleSessionPrs(ctx, projectSessionId));
      const kept = await f.t.run((ctx) => settleSessionPrs(ctx, standaloneId));

      expect(settled).toBe(true);
      expect(kept).toBe(false);
      const [projectSession, standalone] = await f.t.run((ctx) =>
        Promise.all([ctx.db.get(projectSessionId), ctx.db.get(standaloneId)]),
      );
      expect(projectSession?.workStatus).toBe("done");
      expect(standalone?.workStatus).toBe("code_review");
    },
    TIMEOUT_MS,
  );

  test(
    "an old task number opens its session, and its project for a project session",
    async () => {
      const f = await fixture();
      await f.t.run(async (ctx) => {
        await ctx.db.insert("sessions", {
          repoId: f.repoId,
          userId: f.userId,
          createdBy: f.userId,
          title: "Moved task",
          status: "closed",
          workStatus: "todo",
          projectId: f.projectId,
          numId: 42,
          legacyTaskNumber: 7,
        });
        await ctx.db.insert("sessions", {
          repoId: f.repoId,
          userId: f.userId,
          createdBy: f.userId,
          title: "Moved quick task",
          status: "closed",
          workStatus: "done",
          numId: 43,
          legacyTaskNumber: 8,
        });
      });
      expect(
        await f.asUser.query(api.sessions.legacyTaskPage, { repoId: f.repoId, taskNumber: 7 }),
      ).toEqual({ sessionNumId: 42, projectNumId: 3 });
      expect(
        await f.asUser.query(api.sessions.legacyTaskPage, { repoId: f.repoId, taskNumber: 8 }),
      ).toEqual({ sessionNumId: 43 });
      expect(
        await f.asUser.query(api.sessions.legacyTaskPage, { repoId: f.repoId, taskNumber: 99 }),
      ).toBeNull();
    },
    TIMEOUT_MS,
  );
});
