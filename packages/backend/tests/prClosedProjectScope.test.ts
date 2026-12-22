import { convexTest } from "convex-test";
import { describe, expect, test } from "bun:test";
import { internal } from "../convex/_generated/api";
import type { Id } from "../convex/_generated/dataModel";
import schema from "../convex/schema";
import { isSessionArchived } from "../convex/_sessions/archive";
import { modules } from "./_helpers/convexModules";
import { insertProjectSession } from "./_helpers/sessions";

const TIMEOUT_MS = 30_000;

const PROJECT_PR = "https://github.com/vvedantb/eva/pull/900";
const QUICK_TASK_PR = "https://github.com/vvedantb/eva/pull/901";

async function fixture() {
  const t = convexTest(schema, modules);
  const ids = await t.run(async (ctx) => {
    const ada = await ctx.db.insert("users", { clerkId: "clerk|ada" });
    const bo = await ctx.db.insert("users", { clerkId: "clerk|bo" });
    const cy = await ctx.db.insert("users", { clerkId: "clerk|cy" });
    const repoId = await ctx.db.insert("githubRepos", {
      owner: "vvedantb",
      name: "eva",
      installationId: 1,
      connectedBy: ada,
    });
    const projectId = await ctx.db.insert("projects", {
      repoId,
      userId: ada,
      title: "Billing rewrite",
      rawInput: "rewrite billing",
      numId: 7,
      branchVersion: 2,
      branchName: "eva/project-billing-v2",
      prUrl: PROJECT_PR,
    });

    const otherProjectId = await ctx.db.insert("projects", {
      repoId,
      userId: ada,
      title: "Invoices",
      rawInput: "invoices",
      numId: 8,
    });

    const now = Date.now();
    const task = (
      title: string,
      workStatus: "todo" | "in_progress" | "done",
      numId: number,
      project: Id<"projects">,
    ) =>
      insertProjectSession(ctx.db, {
        title,
        workStatus,
        numId,
        repoId,
        userId: ada,
        projectId: project,
        status: "closed",
        createdAt: now,
        updatedAt: now,
        createdBy: ada,
      });

    const shipped = await task("Shipped", "done", 1, projectId);
    const building = await task("Building", "in_progress", 2, projectId);
    const queued = await task("Queued", "todo", 3, projectId);
    const quick = await task("Standalone", "in_progress", 4, otherProjectId);

    const subscribe = (sessionId: Id<"sessions">, userId: Id<"users">) =>
      ctx.db.insert("taskSubscribers", {
        sessionId,
        userId,
        subscribed: true,
        createdAt: now,
        updatedAt: now,
      });
    await subscribe(shipped, ada);
    await subscribe(building, ada);
    await subscribe(queued, bo);
    await ctx.db.insert("taskSubscribers", {
      sessionId: queued,
      userId: cy,
      subscribed: false,
      createdAt: now,
      updatedAt: now,
    });
    await subscribe(quick, ada);

    await ctx.db.insert("pullRequests", {
      repoId,
      prUrl: PROJECT_PR,
      prNumber: 900,
      headBranch: "eva/project-billing-v2",
      state: "open",
      primary: true,
      origin: "eva",
      owner: { kind: "project", projectId },
      createdAt: now,
      updatedAt: now,
    });
    await ctx.db.insert("pullRequests", {
      repoId,
      prUrl: QUICK_TASK_PR,
      prNumber: 901,
      headBranch: `eva/session-${quick}`,
      state: "open",
      primary: true,
      origin: "eva",
      owner: { kind: "session", sessionId: quick },
      createdAt: now,
      updatedAt: now,
    });

    return { ada, bo, cy, repoId, projectId, shipped, building, queued, quick };
  });
  return { t, ids };
}

function statuses(
  t: ReturnType<typeof convexTest>,
  sessionIds: Id<"sessions">[],
) {
  return t.run(async (ctx) =>
    Promise.all(
      sessionIds.map(async (sessionId) => {
        const session = await ctx.db.get(sessionId);
        return session?.workStatus;
      }),
    ),
  );
}

function notificationsFor(
  t: ReturnType<typeof convexTest>,
  userId: Id<"users">,
) {
  return t.run(async (ctx) =>
    ctx.db
      .query("notifications")
      .filter((q) => q.eq(q.field("userId"), userId))
      .collect(),
  );
}

describe("a project's own (legacy) pull request ending", () => {
  for (const merged of [false, true]) {
    test(
      `${merged ? "merging" : "closing"} leaves the project, its tasks and their subscribers alone`,
      async () => {
        const { t, ids } = await fixture();
        await t.mutation(internal.githubWebhook.handlePullRequestEvent, {
          prUrl: PROJECT_PR,
          action: "closed",
          merged,
        });

        expect(
          await statuses(t, [ids.shipped, ids.building, ids.queued]),
          "a project PR is not a verdict on what each task did",
        ).toEqual(["done", "in_progress", "todo"]);
        expect(await notificationsFor(t, ids.ada)).toHaveLength(0);
      },
      TIMEOUT_MS,
    );
  }
});

describe("another project's session's pull request", () => {
  test(
    "moves the session to done on merge without touching this project's sessions",
    async () => {
      const { t, ids } = await fixture();
      await t.mutation(internal.githubWebhook.handlePullRequestEvent, {
        prUrl: QUICK_TASK_PR,
        action: "closed",
        merged: true,
      });

      expect(await statuses(t, [ids.quick])).toEqual(["done"]);
      expect(
        await statuses(t, [ids.shipped, ids.building, ids.queued]),
      ).toEqual(["done", "in_progress", "todo"]);
      const notifications = await notificationsFor(t, ids.ada);
      expect(notifications).toHaveLength(1);
      expect(notifications[0].title).toContain('"Standalone" moved to done');
    },
    TIMEOUT_MS,
  );

  test(
    "retires the session, so its preview stops being startable",
    async () => {
      const { t, ids } = await fixture();
      await t.mutation(internal.githubWebhook.handlePullRequestEvent, {
        prUrl: QUICK_TASK_PR,
        action: "closed",
        merged: true,
      });

      const session = await t.run((ctx) => ctx.db.get(ids.quick));
      expect(session && isSessionArchived(session)).toBe(true);
    },
    TIMEOUT_MS,
  );

  test(
    "skips a session that already reached a terminal status",
    async () => {
      const { t, ids } = await fixture();
      await t.run((ctx) => ctx.db.patch(ids.quick, { workStatus: "done" }));

      await t.mutation(internal.githubWebhook.handlePullRequestEvent, {
        prUrl: QUICK_TASK_PR,
        action: "closed",
        merged: false,
      });

      expect(
        await statuses(t, [ids.quick]),
        "a closed PR must not undo a session that is already done",
      ).toEqual(["done"]);
      expect(await notificationsFor(t, ids.ada)).toHaveLength(0);
      const events = await t.run((ctx) =>
        ctx.db.query("githubWebhookEvents").collect(),
      );
      expect(events.map((event) => event.status)).toEqual(["skipped"]);
      expect(events.map((event) => event.sessionId)).toEqual([ids.quick]);
    },
    TIMEOUT_MS,
  );
});

describe("a project session holding two pull requests", () => {
  const SECOND_PR = "https://github.com/vvedantb/eva/pull/902";

  test(
    "stays put until its last PR lands, then follows the merge",
    async () => {
      const { t, ids } = await fixture();
      await t.mutation(internal.githubWebhook.handlePullRequestEvent, {
        prUrl: SECOND_PR,
        action: "opened",
        headBranch: `eva/session-${ids.quick}-split`,
        repoOwner: "vvedantb",
        repoName: "eva",
        headInSameRepo: true,
      });

      await t.mutation(internal.githubWebhook.handlePullRequestEvent, {
        prUrl: QUICK_TASK_PR,
        action: "closed",
        merged: false,
      });
      expect(
        await statuses(t, [ids.quick]),
        "the second PR is still open",
      ).toEqual(["in_progress"]);

      await t.mutation(internal.githubWebhook.handlePullRequestEvent, {
        prUrl: SECOND_PR,
        action: "closed",
        merged: true,
      });
      expect(await statuses(t, [ids.quick])).toEqual(["done"]);
      const session = await t.run((ctx) => ctx.db.get(ids.quick));
      expect(session?.prCount).toBe(2);
      expect(session?.prUrl).toBe(QUICK_TASK_PR);
    },
    TIMEOUT_MS,
  );
});
