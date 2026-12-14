import { convexTest } from "convex-test";
import crons from "@convex-dev/crons/test";
import workflow from "@convex-dev/workflow/test";
import { afterEach, beforeEach, describe, expect, test, vi } from "bun:test";
import { api, internal } from "../convex/_generated/api";
import schema from "../convex/schema";
import { modules } from "./_helpers/convexModules";

const TIMEOUT_MS = 30_000;
const OWNER = "clerk|automation-owner";
const TEAMMATE = "clerk|automation-teammate";

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["setTimeout"] });
});
afterEach(() => {
  vi.useRealTimers();
});

async function fixture() {
  const t = convexTest(schema, modules);
  workflow.register(t);
  crons.register(t);
  const ids = await t.run(async (ctx) => {
    const ownerId = await ctx.db.insert("users", { clerkId: OWNER });
    const teammateId = await ctx.db.insert("users", { clerkId: TEAMMATE });
    const teamId = await ctx.db.insert("teams", {
      name: "Eva",
      createdBy: ownerId,
      createdAt: 0,
    });
    for (const userId of [ownerId, teammateId]) {
      await ctx.db.insert("teamMembers", {
        teamId,
        userId,
        role: "member",
        joinedAt: 0,
      });
    }
    const repoId = await ctx.db.insert("githubRepos", {
      owner: "vvedantb",
      name: "eva",
      installationId: 1,
      connectedBy: ownerId,
      teamId,
    });
    const automationId = await ctx.db.insert("automations", {
      repoId,
      title: "Nightly audit",
      description: "Audit the repo",
      cronSchedule: "0 3 * * *",
      enabled: true,
      createdBy: ownerId,
      createdAt: 0,
      updatedAt: 0,
    });
    return { repoId, automationId };
  });
  const runs = () =>
    t.run(async (ctx) =>
      ctx.db
        .query("automationRuns")
        .withIndex("by_automation", (q) =>
          q.eq("automationId", ids.automationId),
        )
        .collect(),
    );
  return {
    t,
    ...ids,
    runs,
    owner: t.withIdentity({ subject: OWNER }),
    teammate: t.withIdentity({ subject: TEAMMATE }),
  };
}

describe("automation lifecycle", () => {
  test(
    "a deleted automation cannot be switched back on or scheduled",
    async () => {
      const f = await fixture();
      await f.owner.mutation(api.automations.remove, { id: f.automationId });
      await expect(
        f.teammate.mutation(api.automations.update, {
          id: f.automationId,
          enabled: true,
        }),
      ).rejects.toThrow();
      const row = await f.t.run(async (ctx) => ctx.db.get(f.automationId));
      expect(row?.enabled).toBe(false);
      expect(row?.cronJobId).toBeUndefined();
    },
    TIMEOUT_MS,
  );

  test(
    "a deleted automation does not run from its cron or by hand",
    async () => {
      const f = await fixture();
      await f.owner.mutation(api.automations.remove, { id: f.automationId });
      // A row that predates the fix: soft-deleted but still flagged enabled.
      await f.t.run(async (ctx) =>
        ctx.db.patch(f.automationId, { enabled: true }),
      );
      await f.t.mutation(internal.automations.triggerAutomation, {
        automationId: f.automationId,
      });
      await expect(
        f.teammate.mutation(api.automations.runNow, {
          automationId: f.automationId,
        }),
      ).rejects.toThrow();
      expect(await f.runs()).toHaveLength(0);
    },
    TIMEOUT_MS,
  );

  test(
    "removing an automation cancels its in-flight run",
    async () => {
      const f = await fixture();
      const runId = await f.t.run(async (ctx) =>
        ctx.db.insert("automationRuns", {
          automationId: f.automationId,
          repoId: f.repoId,
          status: "running",
          startedAt: 0,
          acknowledged: false,
        }),
      );
      await f.owner.mutation(api.automations.remove, { id: f.automationId });
      const run = await f.t.run(async (ctx) => ctx.db.get(runId));
      expect(run?.status).toBe("cancelled");
    },
    TIMEOUT_MS,
  );

  test(
    "a paused automation can be switched back on",
    async () => {
      const f = await fixture();
      await f.owner.mutation(api.automations.update, {
        id: f.automationId,
        enabled: false,
      });
      await f.teammate.mutation(api.automations.update, {
        id: f.automationId,
        enabled: true,
      });
      const row = await f.t.run(async (ctx) => ctx.db.get(f.automationId));
      expect(row?.enabled).toBe(true);
      expect(row?.cronJobId).toBeDefined();
    },
    TIMEOUT_MS,
  );
});
