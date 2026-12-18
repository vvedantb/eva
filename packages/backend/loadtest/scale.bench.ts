import { test, expect } from "bun:test";
import { convexTest } from "convex-test";
import { transcriptTailArgs } from "@eva/shared/chatTranscript";
import { percentiles } from "@eva/shared/performanceMetrics";
import { api } from "../convex/_generated/api";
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
    const sessionId = await db.insert("sessions", { owner: { kind: "project", projectId }, repoId, userId, title: "Perf", status: "closed" });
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
    const id = await measure("create", () => user.mutation(api.agentTasks.createQuickTask, { repoId, description: "Create benchmark task " + i }));
    await measure("update", () => user.mutation(api.agentTasks.update, { id, title: "Renamed" }));
    expect((await t.run(ctx => ctx.db.get(id)))?.title).toBe("Renamed");
    await measure("archive", () => user.mutation(api.agentTasks.archive, { id }));
    expect((await t.run(ctx => ctx.db.get(id)))?.archivedAt).toBeDefined();
  }
  for (let start = 0; start < 100000; start += 1000) {
    await t.run(async ({ db }) => {
      for (let i = start; i < start + 1000; i++) {
        if (i < 10000) await db.insert("agentTasks", {
          repoId, projectId, createdBy: userId, createdAt: i, updatedAt: i, title: "Task " + i,
          status: i === 9999 ? "code_review" : "done", prState: i === 9999 ? "open" : undefined,
        });
        await db.insert("messages", { parentId, role: i % 2 ? "assistant" : "user", timestamp: i, content: "Message " + i });
      }
    });
  }
  for (let i = 0; i <= 5; i++) {
    const rows = await measure("needsYou", () => user.query(api.needsYou.list, {}));
    expect(rows.map(row => row.title)).toContain("Task 9999");
    const inbox = await measure("inbox", () => user.query(api.inbox.list, {}));
    expect(inbox.length).toBeGreaterThan(0);
    const messages = await measure("transcript", () => user.query(api.messages.listByParent, transcriptTailArgs(parentId)));
    expect(JSON.stringify(messages)).toContain("Message 99999");
  }
  for (const [name, values] of samples) {
    const stats = percentiles(values.slice(1));
    console.log("In-memory benchmark", name, stats);
    expect(stats?.median).toBeLessThan(["create", "archive", "update"].includes(name) ? 100 : 3000);
  }
}, 180000);
