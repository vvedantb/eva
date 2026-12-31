import { convexTest } from "convex-test";
import { afterEach, beforeEach, expect, test, vi } from "bun:test";
import {
  advanceDeploymentPoll,
  MAX_POLL_ATTEMPTS,
  startDeploymentPoll,
} from "../convex/_deployment/poll";
import { internal } from "../convex/_generated/api";
import schema from "../convex/schema";
import { modules } from "./_helpers/convexModules";
import { insertStandaloneSession } from "./_helpers/sessions";

beforeEach(() => {
  vi.useFakeTimers();
});
afterEach(() => {
  vi.useRealTimers();
});

const waiting = { kind: "waiting" } as const;
const ready = {
  kind: "status",
  status: "deployed",
  url: "https://example.test",
  awaitingAlias: false,
} as const;

test("a fresh poll clears the old URL, rejects older jobs and settles only once", () => {
  const first = startDeploymentPoll();
  const second = startDeploymentPoll(first.deploymentPoll);
  expect(second.deploymentUrl).toBeUndefined();
  expect(advanceDeploymentPoll(second, { generation: 1, attempt: 0 }, ready)).toBeNull();
  expect(advanceDeploymentPoll(second, { attempt: 0 }, ready)).toBeNull();
  const finished = advanceDeploymentPoll(second, { generation: 2, attempt: 0 }, ready);
  expect(finished?.deploymentStatus).toBe("deployed");
  expect(finished?.deploymentUrl).toBe(ready.url);
  if (!finished) throw new Error("No result");
  expect(
    advanceDeploymentPoll(finished, { generation: 2, attempt: 1 }, waiting),
  ).toBeNull();
});

test("absent deployments, errors and non-terminal statuses stop at the retry limit", () => {
  for (const observation of [
    waiting,
    { kind: "status", status: "building", awaitingAlias: false } as const,
  ]) {
    const attempt = MAX_POLL_ATTEMPTS;
    const next = advanceDeploymentPoll(
      { deploymentStatus: "queued", deploymentUrl: "old" },
      { attempt },
      observation,
    );
    expect(next?.deploymentPoll.phase).toBe("settled");
    expect(next?.deploymentStatus).toBe("timed_out");
    expect(next?.deploymentUrl).toBeUndefined();
  }
});

test("retried alias lookup cannot regress a successful deployment", () => {
  const next = advanceDeploymentPoll(
    startDeploymentPoll(),
    { generation: 1, attempt: 0 },
    { ...ready, url: undefined, awaitingAlias: true },
  );
  if (!next) throw new Error("Missing retry");
  expect(next.deploymentPoll.phase).toBe("polling");
  const delayed = advanceDeploymentPoll(
    next,
    { generation: 1, attempt: 1 },
    waiting,
  );
  if (!delayed) throw new Error("Missing retry");
  expect(delayed.deploymentPoll.phase).toBe("polling");
  expect(delayed.deploymentStatus).toBe("deployed");
  expect(
    advanceDeploymentPoll(delayed, { generation: 1, attempt: 2 }, ready)
      ?.deploymentUrl,
  ).toBe(ready.url);
});

test("a poll that finds nothing new leaves the session row alone and polls again", async () => {
  const t = convexTest(schema, modules);
  const oldRowThatAnyWriteWouldStrip = {
    deploymentPoll: { phase: "polling", generation: 1, attempt: 3 },
    deploymentStatus: "queued",
  } as const;
  const target = await t.run(async (ctx) => {
    const userId = await ctx.db.insert("users", { clerkId: "clerk|ada" });
    const repoId = await ctx.db.insert("githubRepos", {
      owner: "acme",
      name: "eva",
      installationId: 1,
    });
    const sessionId = await insertStandaloneSession(ctx.db, {
      repoId,
      userId,
      title: "Session",
      status: "active",
      ...oldRowThatAnyWriteWouldStrip,
    });
    return {
      sessionId,
      repoId,
      installationId: 1,
      repoOwner: "acme",
      repoName: "eva",
      branchName: "eva/session-1",
    };
  });
  const read = () =>
    t.run(async (ctx) => {
      const session = await ctx.db.get(target.sessionId);
      const jobs = await ctx.db.system.query("_scheduled_functions").collect();
      return {
        poll: session?.deploymentPoll,
        status: session?.deploymentStatus,
        url: session?.deploymentUrl,
        jobs: jobs.map((job) => job.args[0]),
      };
    });
  const poll = (
    generation: number,
    attempt: number,
    observation: typeof waiting | typeof ready,
  ) =>
    t.mutation(internal.sessions.updateDeploymentStatus, {
      ...target,
      generation,
      attempt,
      observation,
    });

  await poll(1, 3, waiting);
  expect(await read()).toEqual({
    poll: oldRowThatAnyWriteWouldStrip.deploymentPoll,
    status: "queued",
    url: undefined,
    jobs: [{ ...target, generation: 1, attempt: 4 }],
  });

  await t.mutation(
    internal.sessionWorkflow.scheduleSessionDeploymentTracking,
    target,
  );
  await poll(1, 4, ready);
  const restarted = await read();
  expect(restarted.poll).toEqual({ phase: "polling", generation: 2 });
  expect(restarted.status).toBe("queued");
  expect(restarted.jobs).toHaveLength(2);

  await poll(2, 0, ready);
  const finished = await read();
  expect(finished.poll).toEqual({ phase: "settled", generation: 2 });
  expect(finished.status).toBe("deployed");
  expect(finished.url).toBe(ready.url);
  expect(finished.jobs).toHaveLength(2);
});
