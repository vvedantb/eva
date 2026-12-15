import { convexTest } from "convex-test";
import { afterEach, beforeEach, describe, expect, test, vi } from "bun:test";
import { api } from "../convex/_generated/api";
import schema from "../convex/schema";
import { findWorkSession } from "../convex/_sessions/owner";
import { resolvePrOwnerFromBranch } from "../convex/_pullRequests/store";
import { addedTaskStatus } from "../convex/_sessions/addToProject";
import { buildSessionBranchName } from "../convex/_git/branchNames";
import { modules } from "./_helpers/convexModules";
import { insertStandaloneSession } from "../convex/_sessions/sessionTask";

const TIMEOUT_MS = 30_000;
const CLERK_ID = "clerk|add-to-project";
const STRANGER = "clerk|add-to-project-stranger";
const PR_URL = "https://github.com/vvedantb/eva/pull/4242";

async function fixture() {
  const t = convexTest(schema, modules);
  const ids = await t.run(async (ctx) => {
    const userId = await ctx.db.insert("users", { clerkId: CLERK_ID });
    await ctx.db.insert("users", { clerkId: STRANGER });
    const repoId = await ctx.db.insert("githubRepos", {
      owner: "vvedantb",
      name: "eva",
      installationId: 1,
      connectedBy: userId,
    });
    const projectId = await ctx.db.insert("projects", {
      repoId,
      userId,
      title: "Checkout v2",
      rawInput: "Checkout v2",
      numId: 7,
    });
    const sessionId = await insertStandaloneSession(ctx.db, {
      repoId,
      userId,
      createdBy: userId,
      title: "Promo box on mobile",
      status: "closed",
      numId: 41,
      prUrl: PR_URL,
      prState: "open",
    });
    const created = await ctx.db.get(sessionId);
    if (created?.owner.kind === "standalone") {
      await ctx.db.patch(created.owner.taskId, { numId: 5 });
    }
    const branch = buildSessionBranchName(sessionId);
    await ctx.db.patch(sessionId, { branchName: branch });
    const otherRepoId = await ctx.db.insert("githubRepos", {
      owner: "vvedantb",
      name: "docs",
      installationId: 1,
      connectedBy: userId,
    });
    const otherSessionId = await insertStandaloneSession(ctx.db, {
      repoId: otherRepoId,
      userId,
      createdBy: userId,
      title: "Docs for checkout",
      status: "closed",
      numId: 3,
    });
    const chatId = await ctx.db.insert("sessionChats", {
      sessionId,
      repoId,
      userId,
    });
    await ctx.db.insert("messages", {
      parentId: chatId,
      role: "user",
      content: "Move the promo box above the total.",
      timestamp: 1_000,
    });
    await ctx.db.insert("pullRequests", {
      repoId,
      prUrl: PR_URL,
      prNumber: 4242,
      headBranch: branch,
      state: "open",
      primary: true,
      origin: "eva",
      owner: { kind: "session", sessionId },
      createdAt: 0,
      updatedAt: 0,
    });
    const docId = await ctx.db.insert("docs", {
      repoId,
      title: "Notes",
      content: "Promo box notes",
      sourceKind: "session",
      sourceSessionId: sessionId,
      createdBy: userId,
      createdAt: 0,
      updatedAt: 0,
    });
    return {
      userId,
      repoId,
      projectId,
      sessionId,
      otherRepoId,
      otherSessionId,
      docId,
      branch,
    };
  });
  return {
    t,
    asUser: t.withIdentity({ subject: CLERK_ID }),
    asStranger: t.withIdentity({ subject: STRANGER }),
    ...ids,
  };
}

describe("add a session to a project", () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  test(
    "moving the task out of its project makes it a standalone session again, with its PR and docs",
    async () => {
      const f = await fixture();
      const { taskId } = await f.asUser.mutation(api.sessions.addToProject, {
        sessionId: f.sessionId,
        projectId: f.projectId,
      });
      await f.asUser.mutation(api.agentTasks.update, { id: taskId, projectId: null });

      const state = await f.t.run(async (ctx) => ({
        task: await ctx.db.get(taskId),
        session: await ctx.db.get(f.sessionId),
        pr: await ctx.db
          .query("pullRequests")
          .withIndex("by_session", (q) => q.eq("owner.sessionId", f.sessionId))
          .first(),
        doc: await ctx.db.get(f.docId),
      }));
      expect(state.task?.projectId).toBeUndefined();
      expect(state.task?.origin).toBe("session");
      expect(state.session?.owner).toEqual({ kind: "standalone", taskId });
      expect(state.pr?.prUrl).toBe(PR_URL);
      expect(state.doc).toMatchObject({ sourceKind: "session", sourceSessionId: f.sessionId });
    },
    TIMEOUT_MS,
  );

  test(
    "the session becomes a project task's session, keeping its branch and PR",
    async () => {
      const f = await fixture();
      const { taskId, href } = await f.asUser.mutation(
        api.sessions.addToProject,
        { sessionId: f.sessionId, projectId: f.projectId },
      );

      const state = await f.t.run(async (ctx) => {
        const task = await ctx.db.get(taskId);
        const session = await ctx.db.get(f.sessionId);
        const pr = await ctx.db
          .query("pullRequests")
          .withIndex("by_task", (q) => q.eq("owner.taskId", taskId))
          .first();
        const doc = await ctx.db.get(f.docId);
        const worked = task ? await findWorkSession(ctx.db, task) : null;
        const fromBranch = await resolvePrOwnerFromBranch(ctx.db, {
          branch: f.branch,
          repoOwner: "vvedantb",
          repoName: "eva",
        });
        return { task, session, pr, doc, worked, fromBranch };
      });

      expect(state.task?.projectId).toBe(f.projectId);
      expect(state.task?.branchName).toBe(f.branch);
      expect(state.task?.status).toBe("code_review");
      expect(state.task?.description).toBe(
        "Move the promo box above the total.",
      );
      expect(state.task?.prUrl).toBe(PR_URL);
      expect(state.session?.owner).toEqual({ kind: "task", taskId });
      expect(state.worked?._id).toBe(f.sessionId);
      expect(state.pr?.prUrl).toBe(PR_URL);
      expect(state.doc?.sourceKind).toBe("task");
      expect(state.doc?.sourceTaskId).toBe(taskId);
      expect(state.doc?.sourceSessionId).toBeUndefined();
      expect(state.fromBranch?.owner).toEqual({ kind: "task", taskId });
      expect(
        await f.asUser.query(api.sessions.list, { repoId: f.repoId }),
      ).toEqual(
        expect.not.arrayContaining([
          expect.objectContaining({ _id: f.sessionId }),
        ]),
      );
      expect(href).toBe(
        `/vvedantb/eva/projects/7/${state.task?.numId}`,
      );
      expect(
        await f.asUser.query(api.sessions.ownerPageHref, {
          sessionId: f.sessionId,
        }),
      ).toBe(href);
    },
    TIMEOUT_MS,
  );

  test(
    "only the creator may add it, and only once",
    async () => {
      const f = await fixture();
      await expect(
        f.asStranger.mutation(api.sessions.addToProject, {
          sessionId: f.sessionId,
          projectId: f.projectId,
        }),
      ).rejects.toThrow();
      await f.asUser.mutation(api.sessions.addToProject, {
        sessionId: f.sessionId,
        projectId: f.projectId,
      });
      await expect(
        f.asUser.mutation(api.sessions.addToProject, {
          sessionId: f.sessionId,
          projectId: f.projectId,
        }),
      ).rejects.toThrow();
    },
    TIMEOUT_MS,
  );

  test(
    "a session from another repo joins as a task in its own repo",
    async () => {
      const f = await fixture();
      const { taskId } = await f.asUser.mutation(api.sessions.addToProject, {
        sessionId: f.otherSessionId,
        projectId: f.projectId,
      });
      const state = await f.t.run(async (ctx) => ({
        task: await ctx.db.get(taskId),
        session: await ctx.db.get(f.otherSessionId),
      }));
      expect(state.task?.projectId).toBe(f.projectId);
      expect(state.task?.repoId).toBe(f.otherRepoId);
      expect(state.session?.owner).toEqual({ kind: "task", taskId });
    },
    TIMEOUT_MS,
  );

  test("a session's work maps to a status that the scheduler never restarts", () => {
    expect(addedTaskStatus(undefined)).toBe("in_progress");
    expect(addedTaskStatus("draft")).toBe("in_progress");
    expect(addedTaskStatus("open")).toBe("code_review");
    expect(addedTaskStatus("merged")).toBe("done");
  });
});
