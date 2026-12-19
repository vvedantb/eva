import { convexTest } from "convex-test";
import { describe, expect, test } from "bun:test";
import schema from "../convex/schema";
import type { Doc, Id } from "../convex/_generated/dataModel";
import type { MutationCtx } from "../convex/_generated/server";
import {
  migrateSessionRow,
  moveTaskIntoSession,
  repointChatRead,
  repointMessage,
  repointNotification,
  repointPullRequest,
  repointReport,
  repointSubscriber,
} from "../convex/_migrations/tasksIntoSessions";
import { loadWorkSession } from "../convex/_sessions/record";
import { modules } from "./_helpers/convexModules";

async function seed(ctx: MutationCtx) {
  const userId = await ctx.db.insert("users", { clerkId: "clerk|b14" });
  const repoId = await ctx.db.insert("githubRepos", {
    owner: "acme",
    name: "web",
    installationId: 1,
    connectedBy: userId,
  });
  const projectId = await ctx.db.insert("projects", {
    repoId,
    userId,
    title: "Launch",
    rawInput: "Launch",
  });
  const base = { repoId, createdBy: userId, createdAt: 10, updatedAt: 20 };
  const projectTaskId = await ctx.db.insert("agentTasks", {
    ...base,
    title: "Project task",
    description: "Do it",
    status: "code_review",
    projectId,
    numId: 7,
    taskNumber: 2,
    tags: ["ui"],
    priority: "high",
    prUrl: "https://github.com/acme/web/pull/3",
    prState: "open",
    prCount: 1,
  });
  const draftId = await ctx.db.insert("agentTasks", {
    ...base,
    title: "Draft",
    status: "draft",
    numId: 8,
  });
  const deletedId = await ctx.db.insert("agentTasks", {
    ...base,
    title: "Gone",
    status: "todo",
    numId: 9,
    archivedAt: 30,
  });
  const projectSessionId = await ctx.db.insert("sessions", {
    repoId,
    userId,
    title: "Old title",
    status: "closed",
    numId: 41,
    owner: { kind: "task", taskId: projectTaskId },
  });
  const coordinatorId = await ctx.db.insert("sessions", {
    repoId,
    userId,
    title: "Launch",
    status: "closed",
    numId: 42,
    owner: { kind: "project", projectId },
  });
  return { userId, repoId, projectId, projectTaskId, draftId, deletedId, projectSessionId, coordinatorId };
}

type Seeded = Awaited<ReturnType<typeof seed>>;

async function moveAll(ctx: MutationCtx, s: Seeded) {
  for (const id of [s.projectTaskId, s.draftId, s.deletedId]) {
    const task = await ctx.db.get(id);
    if (task) await moveTaskIntoSession(ctx, task);
  }
  for (const id of [s.projectSessionId, s.coordinatorId]) {
    const session = await ctx.db.get(id);
    if (session) await migrateSessionRow(ctx, session);
  }
}

async function movedTo(ctx: MutationCtx, taskId: Id<"agentTasks">): Promise<Doc<"sessions">> {
  const task = await ctx.db.get(taskId);
  const sessionId = task?.movedToSessionId;
  if (sessionId === undefined) throw new Error("task did not move");
  const session = await ctx.db.get(sessionId);
  if (!session) throw new Error("session missing");
  return session;
}

describe("tasksIntoSessions", () => {
  test("copies each task into its session, inserting one with no sandbox when missing", async () => {
    const t = convexTest(schema, modules);
    await t.run(async (ctx) => {
      const s = await seed(ctx);
      await moveAll(ctx, s);

      const project = await movedTo(ctx, s.projectTaskId);
      expect(project._id).toBe(s.projectSessionId);
      expect(project).toMatchObject({
        title: "Project task",
        description: "Do it",
        workStatus: "code_review",
        projectId: s.projectId,
        legacyTaskNumber: 7,
        numId: 41,
        tags: ["ui"],
        priority: "high",
        prState: "open",
        createdAt: 10,
      });
      expect(project.owner).toBeUndefined();

      const draft = await movedTo(ctx, s.draftId);
      expect(draft).toMatchObject({ workStatus: "draft", status: "closed", legacyTaskNumber: 8 });
      expect(draft.sandboxId).toBeUndefined();
      expect(draft.deletedAt).toBeUndefined();

      const deleted = await movedTo(ctx, s.deletedId);
      expect(deleted.deletedAt).toBe(30);

      const coordinator = await ctx.db.get(s.coordinatorId);
      expect(coordinator?.coordinatorOf).toBe(s.projectId);
      expect(coordinator?.owner).toBeUndefined();
    });
  });

  test("re-points task ids to the session id", async () => {
    const t = convexTest(schema, modules);
    await t.run(async (ctx) => {
      const s = await seed(ctx);
      const prId = await ctx.db.insert("pullRequests", {
        repoId: s.repoId,
        prUrl: "https://github.com/acme/web/pull/3",
        prNumber: 3,
        state: "open",
        primary: true,
        origin: "eva",
        owner: { kind: "task", taskId: s.projectTaskId },
        createdAt: 1,
        updatedAt: 1,
      });
      const subscriberId = await ctx.db.insert("taskSubscribers", {
        taskId: s.projectTaskId,
        userId: s.userId,
        subscribed: true,
        createdAt: 1,
        updatedAt: 1,
      });
      const reportId = await ctx.db.insert("projectTaskReports", {
        projectId: s.projectId,
        taskId: s.projectTaskId,
        kind: "ask",
        text: "?",
        state: "open",
        createdAt: 1,
      });
      const messageId = await ctx.db.insert("messages", {
        parentId: s.coordinatorId,
        role: "user",
        content: "hi",
        timestamp: 1,
        coordinatorLink: { projectId: s.projectId, taskId: s.projectTaskId, direction: "to_coordinator" },
      });
      const readId = await ctx.db.insert("chatReads", {
        userId: s.userId,
        parentId: s.projectTaskId,
        repoId: s.repoId,
        lastReadAt: 5,
      });
      const notificationId = await ctx.db.insert("notifications", {
        userId: s.userId,
        type: "mention",
        title: "x",
        read: false,
        createdAt: 1,
        chatTarget: String(s.projectTaskId),
      });
      await moveAll(ctx, s);
      const run = async () => {
        const pr = await ctx.db.get(prId);
        if (pr) await repointPullRequest(ctx, pr);
        const sub = await ctx.db.get(subscriberId);
        if (sub) await repointSubscriber(ctx, sub);
        const report = await ctx.db.get(reportId);
        if (report) await repointReport(ctx, report);
        const message = await ctx.db.get(messageId);
        if (message) await repointMessage(ctx, message);
        const read = await ctx.db.get(readId);
        if (read) await repointChatRead(ctx, read, () => -1);
        const notification = await ctx.db.get(notificationId);
        if (notification) await repointNotification(ctx, notification);
      };
      await run();
      const sessionId = s.projectSessionId;
      expect((await ctx.db.get(prId))?.owner).toEqual({ kind: "session", sessionId });
      expect(await ctx.db.get(subscriberId)).toMatchObject({ sessionId });
      expect(await ctx.db.get(reportId)).toMatchObject({ sessionId });
      expect((await ctx.db.get(subscriberId))?.taskId).toBeUndefined();
      expect((await ctx.db.get(messageId))?.coordinatorLink).toEqual({
        projectId: s.projectId,
        sessionId,
        direction: "to_coordinator",
      });
      expect((await ctx.db.get(readId))?.parentId).toBe(sessionId);
      expect((await ctx.db.get(notificationId))?.chatTarget).toBe(String(sessionId));

      const before = await ctx.db.query("sessions").collect();
      await moveAll(ctx, s);
      await run();
      const after = await ctx.db.query("sessions").collect();
      expect(after).toEqual(before);
      expect((await ctx.db.get(prId))?.owner).toEqual({ kind: "session", sessionId });
    });
  });

  test("an unmigrated session reads its record from its task", async () => {
    const t = convexTest(schema, modules);
    await t.run(async (ctx) => {
      const s = await seed(ctx);
      const work = await loadWorkSession(ctx.db, s.projectSessionId);
      expect(work).toMatchObject({
        title: "Project task",
        workStatus: "code_review",
        projectId: s.projectId,
        legacyTaskNumber: 7,
      });
      expect(await loadWorkSession(ctx.db, s.coordinatorId)).toBeNull();
    });
  });
});
