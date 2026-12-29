import { convexTest } from "convex-test";
import { afterEach, beforeEach, describe, expect, test, vi } from "bun:test";
import { api, internal } from "../convex/_generated/api";
import type { Doc } from "../convex/_generated/dataModel";
import schema from "../convex/schema";
import { insertAutomationRun } from "../convex/_automations/runStatus";
import { modules } from "./_helpers/convexModules";

const TIMEOUT_MS = 30_000;
const OWNER = "clerk|automation-owner";

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["setTimeout"] });
});
afterEach(() => {
  vi.useRealTimers();
});

async function runWithStatus(status: Doc<"automationRuns">["status"]) {
  const t = convexTest(schema, modules);
  const runId = await t.run(async (ctx) => {
    const userId = await ctx.db.insert("users", { clerkId: OWNER });
    const repoId = await ctx.db.insert("githubRepos", {
      owner: "vvedantb",
      name: "eva",
      installationId: 1,
      connectedBy: userId,
    });
    const automationId = await ctx.db.insert("automations", {
      repoId,
      title: "Nightly audit",
      description: "Audit the repo",
      cronSchedule: "",
      enabled: true,
      sendEmail: true,
      createdBy: userId,
      createdAt: 0,
      updatedAt: 0,
    });
    return ctx.db.insert("automationRuns", {
      automationId,
      repoId,
      status,
      startedAt: 0,
      acknowledged: false,
      sandboxId: "sbx_auto",
    });
  });
  const read = () => t.run(async (ctx) => ctx.db.get(runId));
  const scheduled = () =>
    t.run(async (ctx) =>
      (await ctx.db.system.query("_scheduled_functions").collect()).map(
        (job) => job.name,
      ),
    );
  return {
    t,
    runId,
    read,
    scheduled,
    owner: t.withIdentity({ subject: OWNER }),
  };
}

describe("automation run terminal states", () => {
  test("the badge tracks only the newest run, including late completions and acknowledgements", async () => {
    const f = await runWithStatus("running");
    const count = () => f.owner.query(api.automations.countUnreadAll, {});
    const first = await f.read();
    if (!first) throw new Error("Missing run");
    await f.t.mutation(internal.migrations.backfillAutomationBadges, {});
    expect(await count()).toBe(0);
    const runId = await f.t.run(({ db }) => insertAutomationRun(db, {
      repoId: first.repoId, automationId: first.automationId, status: "queued",
      startedAt: Date.now(), acknowledged: false,
    }));
    await f.t.mutation(internal.automations.updateRunStatus, { runId: first._id, status: "error" });
    expect(await count()).toBe(0);
    await f.t.mutation(internal._automationEvents.dispatch.expireEventRun, { runId });
    expect(await count()).toBe(1);
    await f.owner.mutation(api.automations.acknowledgeRun, { runId: first._id });
    expect(await count()).toBe(1);
    await f.owner.mutation(api.automations.acknowledgeRun, { runId });
    expect(await count()).toBe(0);
  }, TIMEOUT_MS);

  test(
    "a late success does not overwrite a cancel or send the email",
    async () => {
      const f = await runWithStatus("cancelled");
      await f.t.mutation(internal.automations.updateRunStatus, {
        runId: f.runId,
        status: "success",
        resultSummary: "done",
      });
      const run = await f.read();
      expect(run?.status).toBe("cancelled");
      expect(run?.email).toBeUndefined();
      expect(await f.scheduled()).not.toContain(
        "automationEmail:sendAutomationEmail",
      );
    },
    TIMEOUT_MS,
  );

  test(
    "cancel deletes the ephemeral sandbox",
    async () => {
      const f = await runWithStatus("running");
      await f.owner.mutation(api.automations.cancelRun, { runId: f.runId });
      expect((await f.read())?.status).toBe("cancelled");
      expect(await f.scheduled()).toContain("sandbox:deleteSandbox");
    },
    TIMEOUT_MS,
  );

  test(
    "a late event settle keeps the cancel but advances the cursor",
    async () => {
      const f = await runWithStatus("cancelled");
      await f.t.mutation(internal._automationEvents.dispatch.settleEventRun, {
        runId: f.runId,
        status: "success",
        message: "Fixed CI",
        eventCursor: 42,
      });
      const run = await f.read();
      expect(run?.status).toBe("cancelled");
      expect(run?.resultSummary).toBeUndefined();
      expect(run?.finishedAt).toBeUndefined();
      expect(run?.eventCursor).toBe(42);
    },
    TIMEOUT_MS,
  );

  test(
    "an event settle on a running run records the outcome",
    async () => {
      const f = await runWithStatus("running");
      await f.t.mutation(internal._automationEvents.dispatch.settleEventRun, {
        runId: f.runId,
        status: "error",
        message: "CI still red",
        eventCursor: 7,
      });
      const run = await f.read();
      expect(run?.status).toBe("error");
      expect(run?.error).toBe("CI still red");
      expect(run?.finishedAt).toBeDefined();
      expect(run?.eventCursor).toBe(7);
    },
    TIMEOUT_MS,
  );

  test(
    "cancel on a finished run changes nothing",
    async () => {
      const f = await runWithStatus("success");
      await f.owner.mutation(api.automations.cancelRun, { runId: f.runId });
      const run = await f.read();
      expect(run?.status).toBe("success");
      expect(run?.finishedAt).toBeUndefined();
    },
    TIMEOUT_MS,
  );
});
