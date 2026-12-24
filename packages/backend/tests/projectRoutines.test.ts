import { convexTest } from "convex-test";
import crons from "@convex-dev/crons/test";
import workflow from "@convex-dev/workflow/test";
import { afterEach, beforeEach, describe, expect, test, vi } from "bun:test";
import { internal } from "../convex/_generated/api";
import type { Doc, Id } from "../convex/_generated/dataModel";
import schema from "../convex/schema";
import { modules } from "./_helpers/convexModules";

const TIMEOUT_MS = 30_000;

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["setTimeout"] });
});
afterEach(() => {
  vi.useRealTimers();
});

type RoutineSeed = Partial<
  Pick<Doc<"projectRoutines">, "enabled" | "gate" | "trigger" | "failureCount">
>;

async function fixture(seed: RoutineSeed) {
  const t = convexTest(schema, modules);
  workflow.register(t);
  crons.register(t);
  const ids = await t.run(async (ctx) => {
    const userId = await ctx.db.insert("users", { clerkId: "clerk|routines" });
    const repoId = await ctx.db.insert("githubRepos", {
      owner: "vvedantb",
      name: "eva",
      installationId: 1,
      connectedBy: userId,
    });
    const projectId = await ctx.db.insert("projects", {
      repoId,
      userId,
      title: "Project",
      rawInput: "Project",
      numId: 1,
      timeZone: "Europe/London",
    });
    const routineId = await ctx.db.insert("projectRoutines", {
      projectId,
      title: "Nudge",
      prompt: "Nudge stuck tasks.",
      createdBy: userId,
      enabled: seed.enabled ?? true,
      trigger: seed.trigger ?? {
        kind: "cron",
        cron: "0 9 * * 1-5",
        timeZone: "Europe/London",
      },
      gate: seed.gate,
      failureCount: seed.failureCount ?? 0,
      createdAt: 0,
      updatedAt: 0,
    });
    return { projectId, routineId };
  });
  return { t, ...ids };
}

async function tick(
  t: Awaited<ReturnType<typeof fixture>>["t"],
  routineId: Id<"projectRoutines">,
) {
  return await t.mutation(internal._projects.routineRun.tickRoutine, {
    routineId,
  });
}

async function state(
  t: Awaited<ReturnType<typeof fixture>>["t"],
  projectId: Id<"projects">,
  routineId: Id<"projectRoutines">,
) {
  return await t.run(async (ctx) => ({
    routine: await ctx.db.get(routineId),
    wakes: await ctx.db
      .query("projectCoordinatorWakes")
      .withIndex("by_project_and_key", (q) => q.eq("projectId", projectId))
      .collect(),
    alerts: (await ctx.db.query("messages").collect()).filter(
      (row) => row.isSystemAlert === true,
    ),
  }));
}

describe("project routine tick", () => {
  test(
    "an off routine does nothing",
    async () => {
      const { t, projectId, routineId } = await fixture({ enabled: false });
      expect(await tick(t, routineId)).toBe("off");
      const after = await state(t, projectId, routineId);
      expect(after.wakes).toHaveLength(0);
      expect(after.routine?.lastRunAt).toBeUndefined();
    },
    TIMEOUT_MS,
  );

  test(
    "a gate that finds nothing records skipped and spends no wake",
    async () => {
      const { t, projectId, routineId } = await fixture({
        gate: "pr_ci_failing",
      });
      expect(await tick(t, routineId)).toBe("skipped");
      const after = await state(t, projectId, routineId);
      expect(after.wakes).toHaveLength(0);
      expect(after.routine?.lastOutcome).toBe("skipped");
      expect(after.routine?.nextRunAt).toBeGreaterThan(Date.now());
    },
    TIMEOUT_MS,
  );

  test(
    "a run wakes the coordinator once; a tick while it is pending skips",
    async () => {
      const { t, projectId, routineId } = await fixture({});
      expect(await tick(t, routineId)).toBe("woke");
      expect(await tick(t, routineId)).toBe("skipped");
      const after = await state(t, projectId, routineId);
      expect(after.wakes).toHaveLength(1);
      expect(after.wakes[0]?.reason).toBe("routine");
      expect(after.wakes[0]?.text).toContain('Routine "Nudge" ran (Weekdays 09:00)');
      expect(after.wakes[0]?.text).toContain("Nudge stuck tasks.");
    },
    TIMEOUT_MS,
  );

  test(
    "three failed runs in a row turn the routine off with a chat note",
    async () => {
      const { t, projectId, routineId } = await fixture({
        trigger: { kind: "cron", cron: "0 9 * * *", timeZone: "Not/AZone" },
      });
      expect(await tick(t, routineId)).toBe("failed");
      expect(await tick(t, routineId)).toBe("failed");
      expect((await state(t, projectId, routineId)).routine?.enabled).toBe(true);
      expect(await tick(t, routineId)).toBe("failed");
      const after = await state(t, projectId, routineId);
      expect(after.routine?.enabled).toBe(false);
      expect(after.routine?.failureCount).toBe(3);
      expect(after.routine?.lastOutcome).toBe("failed");
      expect(after.wakes).toHaveLength(0);
      expect(after.alerts).toHaveLength(1);
      expect(after.alerts[0]?.content).toContain("3 failed runs in a row");
      expect(await tick(t, routineId)).toBe("off");
    },
    TIMEOUT_MS,
  );
});

async function sessionFixture() {
  const f = await fixture({ enabled: false });
  const ids = await f.t.run(async (ctx) => {
    const project = await ctx.db.get(f.projectId);
    if (!project) throw new Error("no project");
    const sessionId = await ctx.db.insert("sessions", {
      repoId: project.repoId,
      userId: project.userId,
      title: "Session",
      status: "closed",
      workStatus: "in_progress",
      numId: 7,
    });
    return { sessionId, userId: project.userId, repoId: project.repoId };
  });
  const agent = {
    owner: { kind: "work" as const, sessionId: String(ids.sessionId) },
    userId: String(ids.userId),
  };
  const queued = () =>
    f.t.run(async (ctx) => await ctx.db.query("queuedMessages").collect());
  const sent = () =>
    f.t.run(async (ctx) =>
      (await ctx.db.query("messages").collect()).filter(
        (row) => row.systemSender?.kind === "routine",
      ),
    );
  return { ...f, ...ids, agent, queued, sent };
}

describe("session routines", () => {
  const create = internal._projects.routines.createRoutineAsAgent;
  const daily = { title: "Digest", prompt: "Post the digest.", cron: "0 9 * * *" };

  test(
    "a run posts the prompt in the session's own chat and wakes no coordinator",
    async () => {
      const f = await sessionFixture();
      const { routineId, when } = await f.t.mutation(create, {
        ...f.agent,
        ...daily,
        timeZone: "Europe/London",
      });
      expect(when).toBe("Daily 09:00");
      expect(await tick(f.t, routineId)).toBe("woke");
      const posts = [...(await f.queued()), ...(await f.sent())];
      expect(posts).toHaveLength(1);
      expect(posts[0]?.content).toContain("Post the digest.");
      expect(posts[0]?.systemSender).toEqual({
        kind: "routine",
        routineId,
        name: "Digest",
      });
      expect((await state(f.t, f.projectId, routineId)).wakes).toHaveLength(0);
    },
    TIMEOUT_MS,
  );

  test(
    "a run is skipped while the last one still waits in the queue, and when the session is done",
    async () => {
      const f = await sessionFixture();
      const { routineId } = await f.t.mutation(create, {
        ...f.agent,
        ...daily,
        timeZone: "UTC",
      });
      await f.t.run(async (ctx) => {
        const chatId = await ctx.db.insert("sessionChats", {
          sessionId: f.sessionId,
          repoId: f.repoId,
          userId: f.userId,
        });
        await ctx.db.insert("queuedMessages", {
          parentId: chatId,
          content: "waiting",
          createdAt: 0,
          order: 0,
          userId: f.userId,
          systemSender: { kind: "routine", routineId, name: "Digest" },
        });
      });
      expect(await tick(f.t, routineId)).toBe("skipped");
      await f.t.run(async (ctx) => {
        for (const row of await ctx.db.query("queuedMessages").collect()) {
          await ctx.db.delete(row._id);
        }
        await ctx.db.patch(f.sessionId, { archive: { archivedAt: 1 } });
      });
      expect(await tick(f.t, routineId)).toBe("skipped");
      expect([...(await f.queued()), ...(await f.sent())]).toHaveLength(0);
    },
    TIMEOUT_MS,
  );

  test(
    "a session that joins a project loses its own routines",
    async () => {
      const f = await sessionFixture();
      const { routineId } = await f.t.mutation(create, {
        ...f.agent,
        ...daily,
        timeZone: "UTC",
      });
      await f.t.run((ctx) =>
        ctx.db.patch(f.sessionId, { projectId: f.projectId }),
      );
      expect(await tick(f.t, routineId)).toBe("off");
      const after = await state(f.t, f.projectId, routineId);
      expect(after.routine?.enabled).toBe(false);
      expect(after.alerts[0]?.content).toContain("now in a project");
      await expect(
        f.t.mutation(create, { ...f.agent, ...daily, timeZone: "UTC" }),
      ).rejects.toThrow("have its own routines");
    },
    TIMEOUT_MS,
  );

  test(
    "a cron reads in the person's time zone and is refused while it is unknown",
    async () => {
      const f = await sessionFixture();
      await expect(
        f.t.mutation(create, { ...f.agent, ...daily }),
      ).rejects.toThrow("time zone is not known");
      await f.t.run((ctx) =>
        ctx.db.patch(f.userId, { timeZone: "Asia/Tokyo" }),
      );
      const { routineId } = await f.t.mutation(create, { ...f.agent, ...daily });
      expect((await state(f.t, f.projectId, routineId)).routine?.trigger).toEqual({
        kind: "cron",
        cron: "0 9 * * *",
        timeZone: "Asia/Tokyo",
      });
    },
    TIMEOUT_MS,
  );

  test(
    "a review comment recorded late is still reported, and only once",
    async () => {
      const f = await sessionFixture();
      const { routineId } = await f.t.mutation(create, {
        ...f.agent,
        ...daily,
        timeZone: "UTC",
        gate: "pr_new_review_comments",
      });
      await f.t.run(async (ctx) => {
        const id = ctx.db.normalizeId("projectRoutines", routineId);
        if (id) await ctx.db.patch(id, { createdAt: 1 });
      });
      const commentedAt = 1_000;
      const watch = {
        startedAt: 1,
        failedChecks: [],
        conflicting: false,
        commentWakes: 0,
        remarksThrough: 1,
      };
      const prId = await f.t.run((ctx) =>
        ctx.db.insert("pullRequests", {
          repoId: f.repoId,
          prUrl: "https://github.com/vvedantb/eva/pull/9",
          prNumber: 9,
          state: "open",
          primary: true,
          origin: "eva",
          owner: { kind: "session", sessionId: f.sessionId },
          watch,
          createdAt: 1,
          updatedAt: 1,
        }),
      );
      expect(await tick(f.t, routineId)).toBe("skipped");
      await f.t.run((ctx) =>
        ctx.db.patch(prId, { watch: { ...watch, remarksThrough: commentedAt } }),
      );
      expect(await tick(f.t, routineId)).toBe("woke");
      await f.t.run(async (ctx) => {
        for (const row of await ctx.db.query("queuedMessages").collect()) {
          await ctx.db.delete(row._id);
        }
      });
      expect(await tick(f.t, routineId)).toBe("skipped");
    },
    TIMEOUT_MS,
  );

  test(
    "one chat cannot change another chat's routine",
    async () => {
      const f = await sessionFixture();
      await expect(
        f.t.mutation(internal._projects.routines.deleteRoutineAsAgent, {
          ...f.agent,
          routineId: String(f.routineId),
        }),
      ).rejects.toThrow("no such routine");
    },
    TIMEOUT_MS,
  );

  test(
    "a merged PR runs the session's own event routine",
    async () => {
      const f = await sessionFixture();
      const { routineId } = await f.t.mutation(create, {
        ...f.agent,
        title: "After merge",
        prompt: "Start the next step.",
        events: ["pr_merged"],
      });
      const prUrl = "https://github.com/vvedantb/eva/pull/9";
      await f.t.run((ctx) =>
        ctx.db.insert("pullRequests", {
          repoId: f.repoId,
          prUrl,
          prNumber: 9,
          state: "merged",
          primary: true,
          origin: "eva",
          owner: { kind: "session", sessionId: f.sessionId },
          createdAt: 1,
          updatedAt: 1,
        }),
      );
      await f.t.mutation(internal._automationEvents.dispatch.dispatch, {
        event: {
          kind: "pr_merged",
          owner: "vvedantb",
          name: "eva",
          prUrl,
          prNumber: 9,
          title: "Step one",
          headSha: "abc",
        },
      });
      expect((await state(f.t, f.projectId, routineId)).routine?.lastOutcome).toBe("woke");
    },
    TIMEOUT_MS,
  );
});
