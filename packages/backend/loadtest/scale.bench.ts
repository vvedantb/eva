import { test, expect } from "bun:test";
import { convexTest } from "convex-test";
import { transcriptOpenArgs } from "@eva/shared/chatTranscript";
import { MAX_COORDINATOR_RETRIES } from "@eva/shared/projectStatus";
import { percentiles } from "@eva/shared/performanceMetrics";
import { api, internal } from "../convex/_generated/api";
import type { Id } from "../convex/_generated/dataModel";
import schema from "../convex/schema";
import { modules } from "../tests/_helpers/convexModules";

test("Eva task mutations and queries with 10k tasks and 100k messages", async () => {
  const t = convexTest(schema, modules);
  const subject = "bench-fixture";
  const user = t.withIdentity({ subject });
  const { repoId, userId, projectId, parentId } = await t.run(async ({ db }) => {
    const userId = await db.insert("users", { clerkId: subject });
    const repoId = await db.insert("githubRepos", { owner: "bench", name: "perf", connectedBy: userId, installationId: 1 });
    const projectId = await db.insert("projects", { userId, repoId, rawInput: "Perf", title: "Perf" });
    const sessionId = await db.insert("sessions", { coordinatorOf: projectId, repoId, userId, title: "Perf", status: "closed" });
    const parentId = await db.insert("sessionChats", { sessionId, repoId, userId });
    return { repoId, userId, projectId, parentId };
  });
  const samples = new Map<string, number[]>();
  async function measure<T>(name: string, run: () => Promise<T>) {
    const start = performance.now();
    const result = await run();
    const values = samples.get(name) ?? [];
    values.push(performance.now() - start);
    samples.set(name, values);
    return result;
  }
  for (let i = 0; i <= 10; i++) {
    const id = await measure("create", () => user.mutation(api.sessions.submitNewWork, { repoId, prompt: "Create benchmark task " + i, submit: { kind: "save" } }).then((r) => r.sessionId));
    await measure("update", () => user.mutation(api.sessions.updateWork, { id, title: "Renamed" }));
    expect((await t.run(ctx => ctx.db.get(id)))?.title).toBe("Renamed");
    await measure("archive", () => user.mutation(api.sessions.deleteWork, { id }));
    expect((await t.run(ctx => ctx.db.get(id)))?.deletedAt).toBeDefined();
  }
  for (let start = 0; start < 100000; start += 1000) {
    await t.run(async ({ db }) => {
      for (let i = start; i < start + 1000; i++) {
        if (i < 10000) await db.insert("sessions", {
          repoId, projectId, userId, status: "closed", createdBy: userId, createdAt: i, updatedAt: i, title: "Task " + i,
          workStatus: i === 9999 ? "todo" : "done", coordinatorRetries: i === 9999 ? MAX_COORDINATOR_RETRIES : undefined,
        });
        await db.insert("messages", { parentId, role: i % 2 ? "assistant" : "user", timestamp: i, content: "Message " + i });
      }
    });
  }
  await t.run(async ({ db }) => {
    const failed = await db.query("sessions").withIndex("by_project_workStatus_deleted_retries", (q) =>
      q.eq("projectId", projectId).eq("workStatus", "todo")).unique();
    if (!failed) throw new Error("Failed task not seeded");
    await db.insert("turns", {
      entityId: failed._id, sessionId: failed._id, streamingEntityId: String(failed._id), repoId, model: "claude:opus",
      state: "error", open: false, turnStartedAt: 1, finishedAt: 2, leaseExpiresAt: 2, leaseGeneration: 1,
      taskRun: { mode: "implementation" },
    });
  });
  const openAfterHistory = transcriptOpenArgs(parentId, Date.now() + 120_000);
  for (let i = 0; i <= 5; i++) {
    const rows = await measure("needsYou", () => user.query(api.needsYou.list, {}));
    expect(rows.map(row => row.title)).toContain("Task 9999");
    const messages = await measure("transcript", () => user.query(api.messages.listByParent, openAfterHistory));
    expect(messages).toHaveLength(openAfterHistory.tail);
    expect(messages.at(-1)?.content).toBe("Message 99999");
  }
  for (const [name, values] of samples) {
    const stats = percentiles(values.slice(1));
    console.log("In-memory benchmark", name, stats);
    expect(stats?.median).toBeLessThan(["create", "archive", "update"].includes(name) ? 100 : 3000);
  }
}, 180000);

test("project and preview query latency with 60 task sessions and 12 comments", async () => {
  const t = convexTest(schema, modules);
  const subject = "project-benchmark";
  const user = t.withIdentity({ subject });
  const { projectId, repoId, userId, chatId, sessionIds } = await t.run(async ({ db }) => {
    const userId = await db.insert("users", { clerkId: subject });
    const repoId = await db.insert("githubRepos", { owner: "bench", name: "repo", installationId: 1, connectedBy: userId });
    const projectId = await db.insert("projects", { userId, repoId, title: "Project", rawInput: "Project" });
    const sessionId = await db.insert("sessions", {
      userId, repoId, title: "Coordinator", status: "closed", coordinatorOf: projectId,
    });
    const chatId = await db.insert("sessionChats", { sessionId, repoId, userId });
    const sessionIds: Id<"sessions">[] = [];
    for (let i = 0; i < 60; i++) {
      const taskId = await db.insert("sessions", {
        repoId, projectId, userId, status: "closed", createdBy: userId, workStatus: i < 30 ? "todo" : "done",
        title: "Task " + i, createdAt: 1, updatedAt: 1,
      });
      sessionIds.push(taskId);
      await db.insert("sessionChats", { sessionId: taskId, userId, repoId });
      if (i < 12) {
        await db.insert("messages", { parentId: chatId, role: "user", userId,
          annotation: { element: "button", pagePath: "/" }, content: "Comment", timestamp: i });
        await db.insert("messages", { parentId: chatId, role: "assistant", content: "Reply", timestamp: i, finishedAt: 1 });
      }
    }
    return { projectId, repoId, userId, chatId, sessionIds };
  });
  async function measure(name: string, expected: number, query: () => Promise<unknown[]>) {
    const samples: number[] = [];
    expect(await query()).toHaveLength(expected);
    for (let i = 0; i < 7; i++) {
      const start = performance.now();
      const rows = await query();
      samples.push(performance.now() - start);
      expect(rows).toHaveLength(expected);
    }
    const max = Math.max(...samples);
    console.log("In-memory benchmark", name, percentiles(samples), { max });
    if (max > 250) console.warn(name, "exceeded 250 ms");
    expect(max).toBeLessThanOrEqual(500);
  }
  await measure("sessions:listByProject", 60, () => user.query(api.sessions.listByProject, { projectId }));
  await measure("needsYou:list", 0, () => user.query(api.needsYou.list, {}));
  await measure("sessions:listFailedRunIds", 0, () =>
    user.query(api.sessions.listFailedRunIds, { repoId, sessionIds }));
  await measure("pullRequests:listForProject", 0, () => user.query(api.pullRequests.listForProject, { projectId }));
  await measure("projects:listStatusesForRepo", 1, () => user.query(api.projects.listStatusesForRepo, { repoId }));
  await measure("previewComments:listForUser", 12, () =>
    t.query(internal.previewComments.listForUser, { userId, chatId }));
}, 120000);
