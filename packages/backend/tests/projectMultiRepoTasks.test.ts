import { convexTest } from "convex-test";
import workflow from "@convex-dev/workflow/test";
import { afterEach, beforeEach, describe, expect, test, vi } from "bun:test";
import { combineRepoPrStates } from "@eva/shared";
import { api, internal } from "../convex/_generated/api";
import type { Id } from "../convex/_generated/dataModel";
import schema from "../convex/schema";
import { recordPullRequest } from "../convex/_pullRequests/store";
import { modules } from "./_helpers/convexModules";

const TIMEOUT_MS = 30_000;
const CLERK_ID = "clerk|multi-repo-task";
const OTHER_CLERK_ID = "clerk|multi-repo-task-other";
const HOME_PR = "https://github.com/vvedantb/eva/pull/12";
const LINKED_PR = "https://github.com/vvedantb/api/pull/7";

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["setTimeout"] });
});
afterEach(() => {
  vi.useRealTimers();
});

async function fixture() {
  const t = convexTest({ schema, modules, transactionLimits: true });
  workflow.register(t);
  const ids = await t.run(async (ctx) => {
    const userId = await ctx.db.insert("users", { clerkId: CLERK_ID });
    const otherUserId = await ctx.db.insert("users", {
      clerkId: OTHER_CLERK_ID,
    });
    const repoId = await ctx.db.insert("githubRepos", {
      owner: "vvedantb",
      name: "eva",
      installationId: 1,
      connectedBy: userId,
    });
    const apiRepoId = await ctx.db.insert("githubRepos", {
      owner: "vvedantb",
      name: "api",
      installationId: 1,
      connectedBy: userId,
    });
    const lockedRepoId = await ctx.db.insert("githubRepos", {
      owner: "someone",
      name: "private",
      installationId: 2,
      connectedBy: otherUserId,
    });
    const projectId = await ctx.db.insert("projects", {
      repoId,
      userId,
      title: "Project",
      rawInput: "Project",
      numId: 1,
    });
    return { userId, repoId, apiRepoId, lockedRepoId, projectId };
  });
  return { t, asUser: t.withIdentity({ subject: CLERK_ID }), ...ids };
}

type Fixture = Awaited<ReturnType<typeof fixture>>;

async function multiRepoTask(f: Fixture) {
  const { sessionIds } = await f.t.mutation(
    internal._projects.batches.createTasksFromCoordinator,
    {
      projectId: f.projectId,
      userId: f.userId,
      tasks: [{ title: "API and client", linkedRepoIds: [f.apiRepoId] }],
    },
  );
  return sessionIds[0];
}

const taskDoc = (f: Fixture, id: Id<"sessions">) =>
  f.t.run(async (ctx) => {
    const session = await ctx.db.get(id);
    if (!session) throw new Error("session missing");
    return session;
  });

const closePr = (f: Fixture, prUrl: string, merged: boolean) =>
  f.t.mutation(internal.githubWebhook.handlePullRequestEvent, {
    prUrl,
    action: "closed",
    merged,
  });

test("a PR list checks each linked repo once and omits inaccessible rows", async () => {
  const f = await fixture();
  const owner = { kind: "project" as const, projectId: f.projectId };
  await f.t.run(async ({ db }) => {
    for (let i = 0; i < 30; i++) {
      await db.insert("pullRequests", {
        owner, repoId: i % 3 === 0 ? f.lockedRepoId : f.apiRepoId,
        prUrl: "https://github.com/vvedantb/api/pull/" + (i + 1),
        prNumber: i + 1, state: "open", origin: "eva",
        primary: i === 1, createdAt: i, updatedAt: i,
      });
    }
  });
  await f.asUser.run(async ctx => {
    const rows = await ctx.runQuery(api.pullRequests.listForOwner, { owner });
    expect(rows).toHaveLength(20);
    expect(rows[0]?.prNumber).toBe(2);
    expect(rows.every(row => row.repoId === f.apiRepoId)).toBe(true);
    expect((await ctx.meta.getTransactionMetrics()).documentsRead.used).toBeLessThan(38);
  });
}, TIMEOUT_MS);

describe("combineRepoPrStates", () => {
  test("open while any repo's PR is open; merged only once all merged", () => {
    expect(combineRepoPrStates([])).toBeUndefined();
    expect(combineRepoPrStates(["draft"])).toBe("draft");
    expect(combineRepoPrStates(["merged", "open"])).toBe("open");
    expect(combineRepoPrStates(["merged", "draft"])).toBe("draft");
    expect(combineRepoPrStates(["merged", "merged"])).toBe("merged");
    expect(combineRepoPrStates(["merged", "closed"])).toBe("closed");
  });
});

describe("a project task across several repos", () => {
  test(
    "the coordinator's linked repo becomes one sessionRepos row on the task's session",
    async () => {
      const f = await fixture();
      const sessionId = await multiRepoTask(f);
      const { rows, session } = await f.t.run(async (ctx) => ({
        rows: await ctx.db
          .query("sessionRepos")
          .withIndex("by_session", (q) => q.eq("sessionId", sessionId))
          .collect(),
        session: await ctx.db.get(sessionId),
      }));
      expect(rows.map((row) => [row.repoId, row.name, row.path])).toEqual([
        [f.apiRepoId, "api", "/tmp/workspace/api"],
      ]);
      expect(rows[0].branchName).toBe(session?.branchName ?? "");
      expect(session?.linkedRepoCount).toBe(1);
    },
    TIMEOUT_MS,
  );

  test(
    "a linked repo the person cannot open, or the home repo, is refused before anything is written",
    async () => {
      const f = await fixture();
      await expect(
        f.t.mutation(internal._projects.batches.createTasksFromCoordinator, {
          projectId: f.projectId,
          userId: f.userId,
          tasks: [
            { title: "Fine" },
            { title: "Locked", linkedRepoIds: [f.lockedRepoId] },
          ],
        }),
      ).rejects.toThrow("has no access to its repository or a linked one");
      await expect(
        f.t.mutation(internal._projects.batches.createTasksFromCoordinator, {
          projectId: f.projectId,
          userId: f.userId,
          tasks: [{ title: "Home twice", linkedRepoIds: [f.repoId] }],
        }),
      ).rejects.toThrow("cannot also be a linked repository");
      const sessions = await f.t.run((ctx) => ctx.db.query("sessions").collect());
      expect(sessions).toEqual([]);
    },
    TIMEOUT_MS,
  );

  test(
    "the task reads open until both PRs merge, then done",
    async () => {
      const f = await fixture();
      const sessionId = await multiRepoTask(f);
      await f.t.run(async (ctx) => {
        await ctx.db.patch(sessionId, { workStatus: "in_progress" });
        const linkRow = await ctx.db
          .query("sessionRepos")
          .withIndex("by_session", (q) => q.eq("sessionId", sessionId))
          .unique();
        if (!linkRow) throw new Error("sessionRepos row missing");
        await recordPullRequest(ctx, {
          owner: { kind: "session", sessionId },
          repoId: f.repoId,
          prUrl: HOME_PR,
          state: "open",
          primary: true,
          origin: "eva",
        });
        await recordPullRequest(ctx, {
          owner: { kind: "session", sessionId, sessionRepoId: linkRow._id },
          repoId: f.apiRepoId,
          prUrl: LINKED_PR,
          state: "open",
          primary: false,
          origin: "eva",
        });
      });
      let task = await taskDoc(f, sessionId);
      expect([task.prState, task.prCount]).toEqual(["open", 2]);

      const listed = await f.asUser.query(api.pullRequests.listForOwner, {
        owner: { kind: "session", sessionId },
      });
      expect(listed.map((pr) => pr.repoName)).toEqual(["eva", "api"]);

      await closePr(f, HOME_PR, true);
      task = await taskDoc(f, sessionId);
      expect([task.prState, task.workStatus]).toEqual(["open", "in_progress"]);

      await closePr(f, LINKED_PR, true);
      task = await taskDoc(f, sessionId);
      expect([task.prState, task.workStatus]).toEqual(["merged", "done"]);
    },
    TIMEOUT_MS,
  );
});
