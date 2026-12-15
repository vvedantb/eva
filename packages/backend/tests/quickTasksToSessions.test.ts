import { convexTest } from "convex-test";
import { describe, expect, test } from "bun:test";
import schema from "../convex/schema";
import { modules } from "./_helpers/convexModules";
import { quickTaskToSession } from "../convex/_sessions/quickTaskToSession";
import { resolvePrOwnerFromBranch } from "../convex/_pullRequests/store";

const TIMEOUT_MS = 30_000;
const PR_URL = "https://github.com/vvedantb/quick-to-session/pull/5";

async function fixture() {
  const t = convexTest(schema, modules);
  const ids = await t.run(async (ctx) => {
    const userId = await ctx.db.insert("users", { clerkId: "clerk|q2s" });
    const repoId = await ctx.db.insert("githubRepos", {
      owner: "vvedantb",
      name: "quick-to-session",
      installationId: 1,
      connectedBy: userId,
    });
    const task = (title: string, extra = {}) =>
      ctx.db.insert("agentTasks", {
        title,
        status: "in_progress",
        repoId,
        createdAt: 1_000,
        updatedAt: 1_000,
        createdBy: userId,
        ...extra,
      });
    const runTaskId = await task("Ran once", { numId: 1 });
    const sessionId = await ctx.db.insert("sessions", {
      repoId,
      userId,
      title: "Ran once",
      status: "closed",
      numId: 9,
      owner: { kind: "task", taskId: runTaskId },
      branchName: `eva/task-${runTaskId}`,
    });
    await ctx.db.insert("pullRequests", {
      repoId,
      prUrl: PR_URL,
      prNumber: 5,
      headBranch: `eva/task-${runTaskId}`,
      state: "open",
      primary: true,
      origin: "eva",
      owner: { kind: "task", taskId: runTaskId },
      createdAt: 1,
      updatedAt: 1,
    });
    const docId = await ctx.db.insert("docs", {
      title: "Notes",
      content: "",
      repoId,
      createdBy: userId,
      createdAt: 1,
      updatedAt: 1,
      sourceKind: "task",
      sourceTaskId: runTaskId,
    });
    const savedTaskId = await task("Saved for later", { status: "todo", numId: 2 });
    const draftId = await task("Draft", { status: "draft", numId: 3 });
    const projectId = await ctx.db.insert("projects", {
      repoId,
      userId,
      title: "Project",
      rawInput: "Project",
      numId: 1,
    });
    const projectTaskId = await task("Project task", { projectId, numId: 4 });
    return { userId, repoId, runTaskId, sessionId, docId, savedTaskId, draftId, projectTaskId };
  });
  return { t, ...ids };
}

describe("quickTasksToSessions", () => {
  test(
    "a run quick task's session becomes standalone and takes its PRs and docs; old branches still find it",
    async () => {
      const f = await fixture();
      expect(await f.t.run((ctx) => quickTaskToSession(ctx, f.runTaskId))).toBe("converted");
      const { session, task, pr, doc, owner } = await f.t.run(async (ctx) => ({
        session: await ctx.db.get(f.sessionId),
        task: await ctx.db.get(f.runTaskId),
        pr: await ctx.db
          .query("pullRequests")
          .withIndex("by_pr_url", (q) => q.eq("prUrl", PR_URL))
          .unique(),
        doc: await ctx.db.get(f.docId),
        owner: await resolvePrOwnerFromBranch(ctx.db, {
          branch: `eva/task-${f.runTaskId}`,
          repoOwner: "vvedantb",
          repoName: "quick-to-session",
        }),
      }));
      expect(session?.owner).toEqual({ kind: "standalone", taskId: f.runTaskId });
      expect(session?.prState).toBe("open");
      expect(task?.origin).toBe("session");
      expect(task?.prState).toBe("open");
      expect(pr?.owner).toEqual({ kind: "session", sessionId: f.sessionId });
      expect(doc).toMatchObject({ sourceKind: "session", sourceSessionId: f.sessionId });
      expect(doc?.sourceTaskId).toBeUndefined();
      expect(owner?.owner).toEqual({ kind: "session", sessionId: f.sessionId });

      expect(await f.t.run((ctx) => quickTaskToSession(ctx, f.runTaskId))).toBe("converted");
      const sessions = await f.t.run((ctx) =>
        ctx.db
          .query("sessions")
          .withIndex("by_owner_task", (q) => q.eq("owner.taskId", f.runTaskId))
          .collect(),
      );
      expect(sessions.map((row) => row._id)).toEqual([f.sessionId]);
    },
    TIMEOUT_MS,
  );

  test(
    "a quick task saved for later gets a standalone session; drafts and project tasks stay",
    async () => {
      const f = await fixture();
      const results = await f.t.run(async (ctx) => [
        await quickTaskToSession(ctx, f.savedTaskId),
        await quickTaskToSession(ctx, f.draftId),
        await quickTaskToSession(ctx, f.projectTaskId),
      ]);
      expect(results).toEqual(["converted", "skipped", "skipped"]);
      const sessionsOf = (taskId: typeof f.savedTaskId) =>
        f.t.run((ctx) =>
          ctx.db
            .query("sessions")
            .withIndex("by_owner_task", (q) => q.eq("owner.taskId", taskId))
            .collect(),
        );
      const saved = await sessionsOf(f.savedTaskId);
      expect(saved).toHaveLength(1);
      expect(saved[0]).toMatchObject({
        owner: { kind: "standalone", taskId: f.savedTaskId },
        status: "closed",
      });
      expect(saved[0]?.sandboxId).toBeUndefined();
      expect(await sessionsOf(f.draftId)).toHaveLength(0);
      expect(await sessionsOf(f.projectTaskId)).toHaveLength(0);
    },
    TIMEOUT_MS,
  );
});
