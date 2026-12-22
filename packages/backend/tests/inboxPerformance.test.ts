import { convexTest } from "convex-test";
import { expect, test } from "bun:test";
import { stampChatActivity } from "../convex/chatReads";
import { mergeInboxRows, needsYouInboxRow } from "@eva/shared/inbox";
import { projectStatus } from "@eva/shared/projectStatus";
import { api, internal } from "../convex/_generated/api";
import { loadProjectTaskFacts } from "../convex/_projects/taskTable";
import { moveSessionIntoProject } from "../convex/_sessions/addToProject";
import { taskLeavesProject } from "../convex/_sessions/leaveProject";
import schema from "../convex/schema";
import { modules } from "./_helpers/convexModules";

async function fixture() {
  const t = convexTest(schema, modules);
  const subject = "inbox-perf";
  const ids = await t.run(async ({ db }) => {
    const userId = await db.insert("users", { clerkId: subject });
    const repoId = await db.insert("githubRepos", { owner: "test", name: "repo", installationId: 1, connectedBy: userId });
    const projectId = await db.insert("projects", { userId, repoId, title: "Project", rawInput: "Project" });
    return { userId, repoId, projectId };
  });
  return { ...ids, t, user: t.withIdentity({ subject }) };
}

test("project list matches full scheduler facts across task stages, asks and archives", async () => {
  const { t, user, projectId, repoId, userId } = await fixture();
  const expected = await t.run(async ({ db }) => {
    await db.insert("sessions", { coordinatorOf: projectId, userId, repoId,
      title: "Coordinator", status: "closed", lastTurnFinishedAt: 50 });
    const statuses: Array<"todo" | "draft" | "in_progress" | "code_review" | "business_review" | "cancelled" | "done"> =
      ["todo", "draft", "in_progress", "code_review", "business_review", "cancelled", "done"];
    for (const workStatus of statuses) {
      const fields = { repoId, projectId, workStatus, userId, createdBy: userId, status: "closed" as const,
        createdAt: 1, updatedAt: 1, title: workStatus };
      const sessionId = await db.insert("sessions", fields);
      await db.insert("projectTaskReports", { projectId, sessionId, kind: "ask", state: "open", text: "Question", createdAt: 10 });
      await db.insert("sessions", { ...fields, prState: "open" });
      await db.insert("sessions", { ...fields, prState: "closed" });
      await db.insert("sessions", { ...fields, deletedAt: 2 });
    }
    const project = await db.get(projectId);
    if (!project) throw new Error("Missing project");
    const { byId, coordinatorTurnOpen } = await loadProjectTaskFacts(db, project);
    const status = projectStatus([...byId.values()], project.completedAt);
    return { projectId, counts: status.counts, stage: status.stage, running: coordinatorTurnOpen, needsYouCount: status.needsYou.length };
  });
  expect(await user.query(api.projects.listStatusesForRepo, { repoId })).toEqual([expected]);
  await t.run(ctx => ctx.db.patch(projectId, { archivedAt: 10 }));
  expect(await user.query(api.projects.listStatusesForRepo, { repoId })).toEqual([]);
  expect(await user.query(api.projects.listStatusesForRepo, { repoId, archived: true })).toEqual([expected]);
}, 30000);

test("a session stays in the inbox, with its project, when it joins and leaves a project", async () => {
  const { t, user, userId, repoId, projectId } = await fixture();
  const { sessionId, readId } = await t.run(async ({ db }) => {
    const sessionId = await db.insert("sessions", { userId, createdBy: userId, repoId, title: "Session",
      status: "closed", workStatus: "todo", origin: "session", lastTurnFinishedAt: 10 });
    const readId = await db.insert("chatReads", { userId, repoId, parentId: sessionId, lastReadAt: 1 });
    return { sessionId, readId };
  });
  const row = async () => (await user.query(api.inbox.list, { repoId })).find(item => item.doneChatId === sessionId);
  expect((await row())?.sessionId).toBeUndefined();
  await t.run(async ctx => {
    const session = await ctx.db.get(sessionId);
    const project = await ctx.db.get(projectId);
    if (!session || !project) throw new Error("Missing session or project");
    await moveSessionIntoProject(ctx, { session, project, creator: userId });
  });
  expect((await t.run(ctx => ctx.db.get(readId)))?.inboxNested).toBeUndefined();
  expect((await row())?.sessionId).toBe(sessionId);
  await t.run(ctx => taskLeavesProject(ctx, sessionId));
  expect(await row()).toMatchObject({ doneChatId: sessionId });
  expect((await row())?.sessionId).toBeUndefined();
}, 30000);

test("project PRs preserve archive order and skip inaccessible tasks and private drafts", async () => {
  const { t, user, repoId, userId, projectId } = await fixture();
  await t.run(async ({ db }) => {
    const other = await db.insert("users", { clerkId: "other" });
    const restricted = await db.insert("githubRepos", { owner: "other", name: "private", installationId: 2, connectedBy: other });
    for (const prNumber of [1, 2, 3, 4]) {
      const repo = prNumber === 3 ? restricted : repoId;
      const author = prNumber === 4 ? other : userId;
      const sessionId = await db.insert("sessions", { projectId, repoId: repo, title: "Task", createdAt: 1, updatedAt: 1,
        userId: author, createdBy: author, status: "closed", workStatus: prNumber === 4 ? "draft" : "done",
        deletedAt: prNumber === 1 ? 200 : undefined });
      await db.insert("pullRequests", { repoId: repo, prNumber, owner: { kind: "session", sessionId },
        origin: "eva", primary: true, state: "open", prUrl: "https://github.com/test/repo/pull/" + prNumber,
        createdAt: 1, updatedAt: 1 });
    }
  });
  const prs = await user.query(api.pullRequests.listForProject, { projectId });
  expect(prs.map(row => row.prNumber)).toEqual([2, 1]);
}, 30000);

test("a preview comment shows the answer it records, not the next assistant row", async () => {
  const { t, userId, repoId, projectId } = await fixture();
  const chatId = await t.run(async ({ db }) => {
    const sessionId = await db.insert("sessions", { coordinatorOf: projectId, userId, repoId,
      title: "Coordinator", status: "closed" });
    const parentId = await db.insert("sessionChats", { sessionId, userId, repoId });
    const annotation = { element: "button", pagePath: "/" };
    const first = await db.insert("messages", { parentId, userId, role: "user", annotation, timestamp: 1, content: "First" });
    await db.insert("messages", { parentId, userId, role: "user", annotation, timestamp: 2, content: "Second" });
    const answer = await db.insert("messages", { parentId, role: "assistant", timestamp: 3, content: "Answer", finishedAt: 4 });
    await db.patch(first, { answerId: answer });
    return parentId;
  });
  const rows = await t.query(internal.previewComments.listForUser, { chatId, userId });
  expect(rows.map(row => row.kind === "message" ? [row.feedback, row.reply?.status] : undefined))
    .toEqual([["Second", undefined], ["First", "done"]]);
}, 30000);

test("inbox ranks recent activity across old reads and counts only top-level conversations", async () => {
  const { t, user, userId, repoId, projectId } = await fixture();
  const chatId = await t.run(async ctx => {
    const { db } = ctx;
    await db.insert("chatReads", { parentId: projectId, userId, repoId, lastReadAt: 1, inboxRank: 0 });
    const sessionId = await db.insert("sessions", {
      userId, repoId, coordinatorOf: projectId, status: "closed", title: "Project",
    });
    const parentId = await db.insert("sessionChats", { sessionId, userId, repoId });
    for (let j = 1; j <= 330; j++) {
      const workId = await db.insert("sessions", {
        repoId, title: "Task " + j, userId, createdBy: userId, status: "closed", workStatus: "done",
        createdAt: 1, updatedAt: j, lastTurnFinishedAt: j, deletedAt: j > 320 ? 400 : undefined,
      });
      await db.insert("chatReads", { parentId: workId, userId, repoId,
        lastReadAt: 0, inboxRank: j === 319 ? undefined : -j });
    }
    const root = await db.insert("messages", { parentId, role: "user", userId, content: "Request", timestamp: 5 });
    await db.insert("messages", { parentId, role: "assistant", content: "Answer", timestamp: 6 });
    await db.insert("messages", { parentId, role: "user", userId, content: "Thread", replyTo: root, timestamp: 7 });
    await db.insert("messages", { parentId, role: "user", userId, content: "Event", taskEvent: { field: "title" }, timestamp: 8 });
    return parentId;
  });
  const before = await user.query(api.inbox.list, { repoId });
  expect(before).toHaveLength(50);
  expect(before.slice(0, 2).map(row => row.title)).toEqual(["Task 320", "Task 319"]);
  await t.run(ctx => stampChatActivity(ctx, chatId, { lastTurnFinishedAt: 600 }));
  const after = await user.query(api.inbox.list, {});
  expect(after).toHaveLength(50);
  expect(after[0]).toMatchObject({ title: "Project", preview: "Answer", newCount: 2, unread: true });
  const undo = await user.mutation(api.inbox.markDone, { chatId: projectId });
  expect((await user.query(api.inbox.list, {}))[0]?.title).toBe("Task 320");
  await user.mutation(api.inbox.undoDone, { chatId: projectId, ...undo });
  expect((await user.query(api.inbox.list, {}))[0]?.title).toBe("Project");
}, 30000);

test("independent Inbox sections reproduce the combined result for mixed conversations", async () => {
  const { t, user, userId, repoId, projectId } = await fixture();
  await t.run(async ({ db }) => {
    await db.patch(projectId, { lastTurnFinishedAt: 50 });
    await db.insert("chatReads", { userId, repoId, parentId: projectId, lastReadAt: 1, inboxRank: -50 });
    await db.insert("sessions", { repoId, status: "closed", workStatus: "code_review", prState: "open",
      title: "Review", userId, createdBy: userId, createdAt: 10, updatedAt: 20 });
    await db.insert("notifications", { repoId, userId, type: "task_complete",
      title: "Complete", chatTarget: String(projectId), read: false, createdAt: 70 });
  });
  for (const args of [{}, { repoId }]) {
    const needs = await user.query(api.needsYou.list, args);
    const chats = await user.query(api.inbox.list, { ...args, section: "chats" });
    const alerts = await user.query(api.inbox.list, { ...args, section: "alerts" });
    expect([needs.length, chats.length, alerts.length]).toEqual([1, 1, 1]);
    expect(mergeInboxRows([...needs.map(needsYouInboxRow), ...chats, ...alerts]))
      .toEqual(await user.query(api.inbox.list, args));
  }
}, 30000);
