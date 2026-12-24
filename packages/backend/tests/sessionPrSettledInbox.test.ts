import { convexTest } from "convex-test";
import { describe, expect, test } from "bun:test";
import { internal } from "../convex/_generated/api";
import schema from "../convex/schema";
import { modules } from "./_helpers/convexModules";
import { insertProjectSession, insertStandaloneSession } from "./_helpers/sessions";


const PR_URL = "https://github.com/vvedantb/eva/pull/664";
const SESSION_TITLE = "Fix the login bug";
const TIMEOUT_MS = 30_000;

async function fixture() {
  const t = convexTest(schema, modules);
  const ids = await t.run(async (ctx) => {
    const ownerUserId = await ctx.db.insert("users", {
      email: "vedant@example.com",
    });
    const repoId = await ctx.db.insert("githubRepos", {
      owner: "vvedantb",
      name: "eva",
      installationId: 1,
      connectedBy: ownerUserId,
    });
    const sessionId = await insertStandaloneSession(ctx.db, {
      repoId,
      userId: ownerUserId,
      createdBy: ownerUserId,
      title: SESSION_TITLE,
      status: "active",
      numId: 42,
      prUrl: PR_URL,
      prState: "open",
      prCount: 1,
    });
    await ctx.db.insert("pullRequests", {
      repoId,
      prUrl: PR_URL,
      prNumber: 664,
      headBranch: `eva/session-${sessionId}`,
      state: "open",
      primary: true,
      origin: "eva",
      owner: { kind: "session", sessionId },
      createdAt: 1,
      updatedAt: 1,
    });
    return { ownerUserId, repoId, sessionId };
  });
  return { t, ...ids };
}

async function listOwnerNotifications(
  t: Awaited<ReturnType<typeof fixture>>["t"],
  userId: Awaited<ReturnType<typeof fixture>>["ownerUserId"],
) {
  return await t.run(async (ctx) =>
    ctx.db
      .query("notifications")
      .withIndex("by_user", (q) => q.eq("userId", userId))
      .collect(),
  );
}

describe("when a session's PRs settle", () => {
  test(
    "a merge notifies nobody and keeps the session live; its task status stays",
    async () => {
      const { t, ownerUserId, sessionId } = await fixture();
      await t.mutation(internal.githubWebhook.handlePullRequestEvent, {
        prUrl: PR_URL,
        action: "closed",
        merged: true,
      });

      expect(await listOwnerNotifications(t, ownerUserId)).toEqual([]);

      const session = await t.run(async (ctx) => ctx.db.get(sessionId));
      expect(session?.archive).toBeUndefined();
      expect(session?.prState).toBe("merged");
      expect(session?.workStatus).toBe("in_progress");

      await t.mutation(internal._agentTasks.settle.settleTaskAfterTurn, {
        sessionId,
        workflowId: "no-workflow",
      });
      const afterTurn = await t.run(async (ctx) => ctx.db.get(sessionId));
      expect(afterTurn?.workStatus, "a turn's end does not settle it either").toBe(
        "in_progress",
      );
    },
    TIMEOUT_MS,
  );

  test(
    "a project session's PR merge still moves it to Done",
    async () => {
      const { t, ownerUserId, repoId } = await fixture();
      const taskPrUrl = "https://github.com/vvedantb/eva/pull/665";
      const projectSessionId = await t.run(async (ctx) => {
        const projectId = await ctx.db.insert("projects", {
          repoId,
          userId: ownerUserId,
          title: "Project",
          rawInput: "Project",
          numId: 1,
        });
        const id = await insertProjectSession(ctx.db, {
          repoId,
          userId: ownerUserId,
          projectId,
          title: "Project task",
          status: "closed",
          workStatus: "in_progress",
          numId: 7,
          createdAt: 1,
          updatedAt: 1,
          createdBy: ownerUserId,
        });
        await ctx.db.insert("pullRequests", {
          repoId,
          prUrl: taskPrUrl,
          prNumber: 665,
          headBranch: `eva/session-${id}`,
          state: "open",
          primary: true,
          origin: "eva",
          owner: { kind: "session", sessionId: id },
          createdAt: 1,
          updatedAt: 1,
        });
        return id;
      });

      await t.mutation(internal.githubWebhook.handlePullRequestEvent, {
        prUrl: taskPrUrl,
        action: "closed",
        merged: true,
      });

      const task = await t.run(async (ctx) => ctx.db.get(projectSessionId));
      expect(task?.workStatus).toBe("done");
      expect(await listOwnerNotifications(t, ownerUserId)).toEqual([]);
    },
    TIMEOUT_MS,
  );
});

describe("a session holding several pull requests", () => {
  const SIDE_PR_URL = "https://github.com/vvedantb/eva/pull/700";

  async function openSidePr(
    t: Awaited<ReturnType<typeof fixture>>["t"],
    sessionId: Awaited<ReturnType<typeof fixture>>["sessionId"],
  ) {
    await t.mutation(internal.githubWebhook.handlePullRequestEvent, {
      prUrl: SIDE_PR_URL,
      action: "opened",
      draft: false,
      title: "Ship the login fix on its own",
      headBranch: `eva/session-${sessionId}-login-fix`,
      baseBranch: "main",
      repoOwner: "vvedantb",
      repoName: "eva",
      headInSameRepo: true,
    });
  }

  test(
    "a PR the agent opened on a side branch is linked to the session",
    async () => {
      const { t, sessionId } = await fixture();
      await openSidePr(t, sessionId);

      const rows = await t.run(async (ctx) =>
        ctx.db
          .query("pullRequests")
          .withIndex("by_session", (q) => q.eq("owner.sessionId", sessionId))
          .collect(),
      );
      const side = rows.find((row) => row.prUrl === SIDE_PR_URL);
      expect(side).toMatchObject({
        primary: false,
        origin: "agent",
        state: "open",
        prNumber: 700,
      });
      const session = await t.run(async (ctx) => ctx.db.get(sessionId));
      expect(session?.prUrl).toBe(PR_URL);
      expect(session?.prCount).toBe(2);
    },
    TIMEOUT_MS,
  );

  test(
    "a branch from a fork is never linked, whatever it is called",
    async () => {
      const { t, sessionId } = await fixture();
      await t.mutation(internal.githubWebhook.handlePullRequestEvent, {
        prUrl: SIDE_PR_URL,
        action: "opened",
        headBranch: `eva/session-${sessionId}-login-fix`,
        repoOwner: "vvedantb",
        repoName: "eva",
        headInSameRepo: false,
      });
      const row = await t.run(async (ctx) =>
        ctx.db
          .query("pullRequests")
          .withIndex("by_pr_url", (q) => q.eq("prUrl", SIDE_PR_URL))
          .first(),
      );
      expect(row).toBeNull();
    },
    TIMEOUT_MS,
  );

  test(
    "the session stays live after its first PR merges and after its last",
    async () => {
      const { t, sessionId } = await fixture();
      await openSidePr(t, sessionId);

      await t.mutation(internal.githubWebhook.handlePullRequestEvent, {
        prUrl: PR_URL,
        action: "closed",
        merged: true,
      });
      let session = await t.run(async (ctx) => ctx.db.get(sessionId));
      expect(session?.archive).toBeUndefined();
      expect(session?.prState).toBe("open");

      await t.mutation(internal.githubWebhook.handlePullRequestEvent, {
        prUrl: SIDE_PR_URL,
        action: "closed",
        merged: true,
      });
      session = await t.run(async (ctx) => ctx.db.get(sessionId));
      expect(session?.archive).toBeUndefined();
      expect(session?.prState).toBe("merged");
    },
    TIMEOUT_MS,
  );
});
