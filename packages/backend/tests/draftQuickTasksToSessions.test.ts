import { convexTest } from "convex-test";
import { describe, expect, test } from "bun:test";
import schema from "../convex/schema";
import { ensureWorkSession } from "../convex/_sessions/ownedSession";
import { taskLeavesProject } from "../convex/_sessions/leaveProject";
import { modules } from "./_helpers/convexModules";

describe("draftQuickTasksToSessions", () => {
  test("a draft quick task's task-owned session becomes standalone, once", async () => {
    const t = convexTest(schema, modules);
    const { taskId, sessionId } = await t.run(async (ctx) => {
      const userId = await ctx.db.insert("users", { clerkId: "clerk|draft-convert" });
      const repoId = await ctx.db.insert("githubRepos", {
        owner: "vvedantb",
        name: "eva",
        installationId: 1,
        connectedBy: userId,
      });
      const now = Date.now();
      const taskId = await ctx.db.insert("agentTasks", {
        repoId,
        title: "Old draft",
        status: "draft",
        numId: 1,
        createdAt: now,
        updatedAt: now,
        createdBy: userId,
      });
      const task = await ctx.db.get(taskId);
      if (!task) throw new Error("task not stored");
      const { session } = await ensureWorkSession(ctx, { kind: "task", task });
      await ctx.db.patch(session._id, { owner: { kind: "task", taskId } });
      await ctx.db.patch(taskId, { origin: undefined });
      return { taskId, sessionId: session._id };
    });

    const convert = () => t.run((ctx) => taskLeavesProject(ctx, taskId));
    await convert();
    await convert();

    const after = await t.run(async (ctx) => ({
      session: await ctx.db.get(sessionId),
      task: await ctx.db.get(taskId),
      sessions: await ctx.db.query("sessions").collect(),
    }));
    expect(after.session?.owner).toEqual({ kind: "standalone", taskId });
    expect(after.task?.origin).toBe("session");
    expect(after.sessions).toHaveLength(1);
  }, 30_000);
});
