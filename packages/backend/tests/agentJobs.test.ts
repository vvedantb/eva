import { convexTest } from "convex-test";
import prosemirrorSync from "@convex-dev/prosemirror-sync/test";
import workflowTest from "@convex-dev/workflow/test";
import { afterEach, beforeEach, describe, expect, test, vi } from "bun:test";
import { api, internal } from "../convex/_generated/api";
import type { Id } from "../convex/_generated/dataModel";
import schema from "../convex/schema";
import { automationRunStreamingEntityId } from "../convex/_chat/agentStreamIds";
import { isTrackedWorkflowRunning, workflow } from "../convex/workflowManager";
import { modules } from "./_helpers/convexModules";

const TIMEOUT_MS = 30_000;
const PR_URL = "https://github.com/vvedantb/eva/pull/1";
const OWNER = "clerk|agent-jobs-owner";
const STRANGER = "clerk|agent-jobs-stranger";

const reply = {
  success: true,
  result: "done",
  error: null,
  activityLog: null,
};

beforeEach(() => {
  vi.useFakeTimers();
});
afterEach(() => {
  vi.restoreAllMocks();
  vi.useRealTimers();
});

async function createFixture() {
  const t = convexTest(schema, modules);
  prosemirrorSync.register(t);
  workflowTest.register(t);
  const ids = await t.run(async (ctx) => {
    const userId = await ctx.db.insert("users", { clerkId: OWNER });
    await ctx.db.insert("users", { clerkId: STRANGER });
    const repoId = await ctx.db.insert("githubRepos", {
      owner: "vvedantb",
      name: "eva",
      installationId: 1,
      connectedBy: userId,
    });
    const docId = await ctx.db.insert("docs", {
      repoId,
      kind: "pr-recap",
      prUrl: PR_URL,
      prNumber: 1,
      title: "Recap",
      content: "",
      createdAt: 0,
      updatedAt: 0,
    });
    const automationId = await ctx.db.insert("automations", {
      repoId,
      title: "Nightly audit",
      description: "Audit the repo",
      cronSchedule: "",
      enabled: true,
      sendEmail: false,
      createdBy: userId,
      createdAt: 0,
      updatedAt: 0,
    });
    const runId = await ctx.db.insert("automationRuns", {
      automationId,
      repoId,
      status: "running",
      startedAt: 0,
      acknowledged: false,
    });
    return { userId, repoId, docId, runId, automationId };
  });
  const scheduled = () =>
    t.run(async (ctx) =>
      (await ctx.db.system.query("_scheduled_functions").collect()).map(
        (job) => ({ name: job.name, args: job.args[0] }),
      ),
    );
  const streamingRows = (entityId: string) =>
    t.run(async (ctx) =>
      ctx.db
        .query("streamingActivity")
        .withIndex("by_entity", (q) => q.eq("entityId", entityId))
        .collect(),
    );
  const addStreamingRow = (entityId: string) =>
    t.run(async (ctx) => {
      await ctx.db.insert("streamingActivity", {
        entityId,
        currentActivity: "Working",
      });
    });
  const openTurn = (
    entityId: Id<"docs"> | Id<"automationRuns">,
    streamingEntityId: string,
    sandboxId: string,
    workflowId: string,
  ) =>
    t.mutation(internal.turns.openAgentTurnLease, {
      entityId,
      streamingEntityId,
      sandboxId,
      repoId: ids.repoId,
      workflowId,
    });
  const owner = t.withIdentity({ subject: OWNER });
  const startRecap = async () => {
    const { docId, workflowId } = await t.mutation(internal.docs.startPrRecap, {
      repoId: ids.repoId,
      userId: ids.userId,
      installationId: 1,
      owner: "vvedantb",
      name: "eva",
      prUrl: PR_URL,
      prNumber: 1,
      prTitle: "Recap",
      headSha: "head",
    });
    expect(docId).toBe(ids.docId);
    return workflowId;
  };
  return {
    t,
    ...ids,
    owner,
    startRecap,
    stranger: t.withIdentity({ subject: STRANGER }),
    scheduled,
    streamingRows,
    addStreamingRow,
    openTurn,
  };
}

test("PR checks skip unrelated documents and reports and run once per head", async () => {
  const t = convexTest({ schema, modules, transactionLimits: { bytesRead: 8192 } });
  workflowTest.register(t);
  const repo = { owner: "test", name: "browser" };
  const docId = await t.run(async ({ db }) => {
    const userId = await db.insert("users", { clerkId: OWNER });
    const repoId = await db.insert("githubRepos", { ...repo, installationId: 1, connectedBy: userId });
    const base = { repoId, title: "Test", createdAt: 0, updatedAt: 0 };
    const content = "x".repeat(50_000);
    await db.insert("docs", { ...base, content });
    await db.insert("docs", { ...base, content, deletedAt: 1, arenaPrRunsUserId: userId });
    const docId = await db.insert("docs", { ...base, content: "", arenaPrRunsUserId: userId });
    await db.insert("arenaScenarios", { ...base, docId, instructions: "Open the app" });
    await db.insert("evaluationReports", {
      repoId, docId, headSha: "old", summary: content, status: "pending", createdAt: 0, updatedAt: 0,
    });
    return docId;
  });
  const args = { ...repo, prNumber: 1, headRef: "branch", headSha: "new" };
  await t.mutation(internal.arenaBrowserWorkflow.startPrRuns, args);
  await t.mutation(internal.arenaBrowserWorkflow.startPrRuns, args);
  const reports = await t.run(({ db }) => db.query("evaluationReports")
    .withIndex("by_doc_head", q => q.eq("docId", docId).eq("headSha", args.headSha)).collect());
  expect(reports).toHaveLength(1);
  expect(reports[0]?.trigger).toBe("pr");
}, TIMEOUT_MS);

describe("startAgentJob", () => {
  test(
    "takes a free slot, schedules the backstop and refuses a busy slot",
    async () => {
      const f = await createFixture();
      await f.t.run(async (ctx) => {
        await ctx.db.patch(f.docId, { activeWorkflowId: "ended-workflow" });
      });

      const workflowId = await f.startRecap();
      expect(workflowId).not.toBe("ended-workflow");
      expect(await f.scheduled()).toContainEqual({
        name: "agentJobs:handleStale",
        args: { ownerId: f.docId, workflowId },
      });

      await expect(
        f.startRecap(),
      ).rejects.toThrow("Another document task is still running");
      const after = await f.t.run(async (ctx) => ctx.db.get(f.docId));
      expect(after?.activeWorkflowId).toBe(workflowId);
    },
    TIMEOUT_MS,
  );
});

test("automation history pages newest first and detects active runs outside the page", async () => {
  const { t, repoId, automationId, owner, stranger, runId } = await createFixture();
  await t.run(async (ctx) => {
    for (let startedAt = 1; startedAt <= 6; startedAt++) {
      await ctx.db.insert("automationRuns", {
        repoId, automationId, startedAt, status: "success", acknowledged: true,
      });
    }
  });
  const args = { automationId, paginationOpts: { cursor: null, numItems: 1 } };
  const latest = await owner.query(api.automations.listRuns, args);
  expect(latest.page.map(r => r.startedAt)).toEqual([6]);
  const older = await owner.query(api.automations.listRuns, {
    automationId, paginationOpts: { cursor: latest.continueCursor, numItems: 5 },
  });
  expect(older.page.map(r => r.startedAt)).toEqual([5, 4, 3, 2, 1]);
  const active = () => owner.query(api.automations.hasActiveRun, { automationId });
  expect(await active()).toBe(true);
  await t.run(ctx => ctx.db.patch(runId, { status: "queued" }));
  expect(await active()).toBe(true);
  await t.run(ctx => ctx.db.patch(runId, { status: "cancelled" }));
  expect(await active()).toBe(false);
  await expect(stranger.query(api.automations.hasActiveRun, { automationId })).rejects.toThrow("Not authorized");
  await expect(stranger.query(api.automations.listRuns, args)).rejects.toThrow("Not authorized");
}, TIMEOUT_MS);

describe("agentJobs:handleCompletion", () => {
  test("automation steps stay out of replays and history, and only members can open them", async () => {
    const f = await createFixture();
    const send = vi.spyOn(workflow, "sendEvent");
    const workflowId = await f.startRecap();
    const lease = await f.openTurn(f.runId, automationRunStreamingEntityId(f.runId), "sbx", workflowId);
    const log = JSON.stringify([{ type: "bash", output: { text: "x".repeat(50_000) } }]);
    await f.owner.mutation(api.agentJobs.handleCompletion, { entityId: f.runId, ...lease, ...reply, activityLog: log });
    expect(send.mock.calls[0]?.[1]).toMatchObject({ value: { activityLog: null } });
    const { page: [run] } = await f.owner.query(api.automations.listRuns, {
      automationId: f.automationId, paginationOpts: { cursor: null, numItems: 1 },
    });
    expect(run.activityLog).toBeUndefined();
    expect(run.activityLogId).toBeDefined();
    expect(await f.owner.query(api.automations.runActivity, { runId: f.runId })).toBe(log);
    await expect(f.stranger.query(api.automations.runActivity, { runId: f.runId })).rejects.toThrow("Not authorized");
  }, TIMEOUT_MS);

  test("moving old logs twice preserves the original steps and writes one copy", async () => {
    const f = await createFixture();
    const log = "log".repeat(2000);
    await f.t.run(({ db }) => db.patch(f.runId, { activityLog: log }));
    const read = () => f.owner.query(api.automations.runActivity, { runId: f.runId });
    expect(await read()).toBe(log);
    expect((await f.t.mutation(internal.migrations.foldRecentRunActivity, {})).moved).toBe(1);
    expect((await f.t.mutation(internal.migrations.foldRecentRunActivity, {})).moved).toBe(0);
    expect(await read()).toBe(log);
  }, TIMEOUT_MS);

  test(
    "refuses a caller without repo access",
    async () => {
      const f = await createFixture();
      const sendEvent = vi.spyOn(workflow, "sendEvent");
      const lease = await f.openTurn(f.docId, String(f.docId), "sbx", "wf-1");

      await expect(
        f.stranger.mutation(api.agentJobs.handleCompletion, {
          entityId: f.docId,
          ...lease,
          ...reply,
        }),
      ).rejects.toThrow("Not authorized");
      const turn = await f.t.run(async (ctx) => ctx.db.get(lease.turnId));
      expect(turn?.open).toBe(true);
      expect(sendEvent).not.toHaveBeenCalled();
    },
    TIMEOUT_MS,
  );

  test(
    "drops a stale lease or a superseded turn",
    async () => {
      const f = await createFixture();
      const sendEvent = vi.spyOn(workflow, "sendEvent");
      const old = await f.openTurn(f.docId, String(f.docId), "sbx", "wf-old");
      const current = await f.openTurn(
        f.docId,
        String(f.docId),
        "sbx",
        "wf-new",
      );

      await f.owner.mutation(api.agentJobs.handleCompletion, {
        entityId: f.docId,
        turnId: current.turnId,
        leaseGeneration: current.leaseGeneration - 1,
        ...reply,
      });
      await f.owner.mutation(api.agentJobs.handleCompletion, {
        entityId: f.docId,
        ...old,
        ...reply,
      });

      const turn = await f.t.run(async (ctx) => ctx.db.get(current.turnId));
      expect(turn?.open).toBe(true);
      expect(sendEvent).not.toHaveBeenCalled();
    },
    TIMEOUT_MS,
  );

  test(
    "a current completion settles the turn and wakes its own workflow",
    async () => {
      const f = await createFixture();
      const sendEvent = vi.spyOn(workflow, "sendEvent");
      const workflowId = await f.startRecap();
      const lease = await f.openTurn(
        f.docId,
        String(f.docId),
        "sbx",
        workflowId,
      );
      await f.t.run(async (ctx) => {
        await ctx.db.patch(f.docId, { activeWorkflowId: "wf-slot" });
      });
      await f.addStreamingRow(String(f.docId));

      await f.owner.mutation(api.agentJobs.handleCompletion, {
        entityId: f.docId,
        ...lease,
        ...reply,
      });

      const turn = await f.t.run(async (ctx) => ctx.db.get(lease.turnId));
      expect(turn?.open).toBe(false);
      expect(turn?.state).toBe("done");
      expect(await f.streamingRows(String(f.docId))).toHaveLength(0);
      expect(sendEvent).toHaveBeenCalledTimes(1);
      expect(sendEvent.mock.calls[0]?.[1]).toMatchObject({
        name: "agentJobComplete",
        workflowId,
        value: reply,
      });
    },
    TIMEOUT_MS,
  );
});

describe("agentJobs.handleStale backstop", () => {
  test(
    "tears down a stale doc job",
    async () => {
      const f = await createFixture();
      await f.t.run(async (ctx) => {
        await ctx.db.patch(f.docId, {
          activeWorkflowId: "wf-doc",
          prRecapStatus: "pending",
        });
      });
      const lease = await f.openTurn(
        f.docId,
        String(f.docId),
        "sbx-doc",
        "wf-doc",
      );
      await f.addStreamingRow(String(f.docId));

      await f.t.mutation(internal.agentJobs.handleStale, {
        ownerId: f.docId,
        workflowId: "wf-earlier",
      });
      expect(
        (await f.t.run(async (ctx) => ctx.db.get(lease.turnId)))?.open,
      ).toBe(true);

      await f.t.mutation(internal.agentJobs.handleStale, {
        ownerId: f.docId,
        workflowId: "wf-doc",
      });

      const { doc, turn } = await f.t.run(async (ctx) => ({
        doc: await ctx.db.get(f.docId),
        turn: await ctx.db.get(lease.turnId),
      }));
      expect(turn?.open).toBe(false);
      expect(turn?.state).toBe("error");
      expect(doc?.activeWorkflowId).toBeUndefined();
      expect(doc?.prRecapStatus).toBe("error");
      expect(await f.streamingRows(String(f.docId))).toHaveLength(0);
      expect(await f.scheduled()).toContainEqual({
        name: "sandbox:deleteSandbox",
        args: { sandboxId: "sbx-doc", repoId: f.repoId },
      });
    },
    TIMEOUT_MS,
  );

  test(
    "tears down a stale automation run",
    async () => {
      const f = await createFixture();
      const streamingEntityId = automationRunStreamingEntityId(f.runId);
      await f.t.run(async (ctx) => {
        await ctx.db.patch(f.runId, {
          activeWorkflowId: "wf-run",
          sandboxId: "sbx-run",
        });
      });
      const lease = await f.openTurn(
        f.runId,
        streamingEntityId,
        "sbx-run",
        "wf-run",
      );
      await f.addStreamingRow(streamingEntityId);

      await f.t.mutation(internal.agentJobs.handleStale, {
        ownerId: f.runId,
        workflowId: "wf-run",
      });

      const { run, turn } = await f.t.run(async (ctx) => ({
        run: await ctx.db.get(f.runId),
        turn: await ctx.db.get(lease.turnId),
      }));
      expect(turn?.open).toBe(false);
      expect(turn?.state).toBe("error");
      expect(run?.status).toBe("error");
      expect(run?.activeWorkflowId).toBeUndefined();
      expect(await f.streamingRows(streamingEntityId)).toHaveLength(0);
      expect(await f.scheduled()).toContainEqual({
        name: "sandbox:deleteSandbox",
        args: { sandboxId: "sbx-run", repoId: f.repoId },
      });
    },
    TIMEOUT_MS,
  );
});

describe("stopAgentJob", () => {
  test(
    "cancelling a run stops its workflow and tears the job down",
    async () => {
      const f = await createFixture();
      const workflowId = await f.startRecap();
      const streamingEntityId = automationRunStreamingEntityId(f.runId);
      await f.t.run(async (ctx) => {
        await ctx.db.patch(f.runId, { activeWorkflowId: workflowId });
      });
      const lease = await f.openTurn(
        f.runId,
        streamingEntityId,
        "sbx-run",
        workflowId,
      );
      await f.addStreamingRow(streamingEntityId);

      await f.owner.mutation(api.automations.cancelRun, { runId: f.runId });

      const { run, turn, running } = await f.t.run(async (ctx) => ({
        run: await ctx.db.get(f.runId),
        turn: await ctx.db.get(lease.turnId),
        running: await isTrackedWorkflowRunning(ctx, workflowId),
      }));
      expect(running).toBe(false);
      expect(turn?.open).toBe(false);
      expect(turn?.state).toBe("cancelled");
      expect(run?.status).toBe("cancelled");
      expect(run?.activeWorkflowId).toBeUndefined();
      expect(await f.streamingRows(streamingEntityId)).toHaveLength(0);
      expect(await f.scheduled()).toContainEqual({
        name: "sandbox:deleteSandbox",
        args: { sandboxId: "sbx-run", repoId: f.repoId },
      });
    },
    TIMEOUT_MS,
  );
});
