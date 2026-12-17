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
