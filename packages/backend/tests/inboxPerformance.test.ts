import { convexTest } from "convex-test";
import { expect, test } from "bun:test";
import { projectStatus } from "@eva/shared/projectStatus";
import { api, internal } from "../convex/_generated/api";
import { loadProjectTaskFacts } from "../convex/_projects/taskTable";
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
    const statuses: Array<"todo" | "draft" | "in_progress" | "done"> = ["todo", "draft", "in_progress", "done"];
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
    const status = projectStatus([...byId.values()], project);
    return { projectId, counts: status.counts, stage: status.stage, running: coordinatorTurnOpen, needsYouCount: status.needsYou.length, asksYou: false };
  });
  expect(await user.query(api.projects.listStatusesForRepo, { repoId })).toEqual([expected]);
  const progress = await user.query(api.projects.getTaskProgress, { projectId });
  await t.mutation(internal.migrations.backfillProjectDoneCounts, {});
  expect((await t.run(ctx => ctx.db.get(projectId)))?.doneTaskCount).toBe(3);
  expect(await user.query(api.projects.listStatusesForRepo, { repoId })).toEqual([expected]);
  await t.mutation(internal.migrations.backfillProjectActivity, {});
  await t.mutation(internal.migrations.backfillProjectActivity, {});
  expect(await t.run(ctx => ctx.db.query("projectTaskActivity").collect())).toHaveLength(3);
  expect(await user.query(api.projects.listStatusesForRepo, { repoId })).toEqual([expected]);
  expect(await user.query(api.projects.getTaskProgress, { projectId })).toEqual(progress);
  expect(await user.query(api.projects.getTaskCount, { projectId })).toEqual(progress.total);
  await t.run(ctx => ctx.db.patch(projectId, { archivedAt: 10 }));
  expect(await user.query(api.projects.listStatusesForRepo, { repoId })).toEqual([]);
  expect(await user.query(api.projects.listStatusesForRepo, { repoId, archived: true })).toEqual([expected]);
}, 30000);

test("project lists combine old and indexed tasks without leaving stale entries on removal", async () => {
  const { t, user, projectId, repoId, userId } = await fixture();
  const fields = { projectId, repoId, userId, status: "closed" as const, title: "Task", workStatus: "in_progress" as const };
  const id = await t.run(async ({ db }) => {
    await db.patch(projectId, { doneTaskCount: 0 });
    return db.insert("sessions", fields);
  });
  await t.mutation(internal.migrations.backfillProjectActivity, {});
  await t.run(ctx => ctx.db.insert("sessions", fields));
  const status = async () => (await user.query(api.projects.listStatusesForRepo, { repoId }))[0];
  expect((await status()).counts.idle).toBe(2);
  await user.mutation(api.sessions.deleteWork, { id });
  expect((await status()).counts.idle).toBe(1);
  await user.mutation(api.sessions.restoreWork, { id });
  expect((await status()).counts.idle).toBe(2);
  await user.mutation(api.sessions.updateWork, { id, projectId: null });
  expect((await status()).counts.idle).toBe(1);
  expect(await t.run(ctx => ctx.db.query("projectTaskActivity").collect())).toHaveLength(0);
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

test("completed counts follow task changes, soft deletion, restoration and detachment", async () => {
  const { t, user, repoId, userId, projectId } = await fixture();
  const id = await t.run(({ db }) => db.insert("sessions", {
    repoId, userId, createdBy: userId, projectId, title: "One", status: "closed", workStatus: "done",
    createdAt: 1, updatedAt: 1,
  }));
  const status = async () => (await user.query(api.projects.listStatusesForRepo, { repoId }))[0];
  const initial = await status();
  await t.mutation(internal.migrations.backfillProjectDoneCounts, {});
  expect(await status()).toEqual(initial);
  expect(initial.stage).toBe("in_progress");
  expect(initial.counts.archived).toBe(1);
  await user.mutation(api.sessions.updateStatus, { id, status: "in_progress" });
  expect((await status()).counts.archived).toBe(0);
  await user.mutation(api.sessions.updateStatus, { id, status: "done" });
  await user.mutation(api.sessions.updateStatus, { id, status: "done" });
  expect((await status()).counts.archived).toBe(1);
  await user.mutation(api.sessions.deleteWork, { id });
  expect((await status()).counts.archived).toBe(0);
  await user.mutation(api.sessions.restoreWork, { id });
  expect((await status()).counts.archived).toBe(1);
  await user.mutation(api.sessions.updateWork, { id, projectId: null });
  expect((await status()).counts.archived).toBe(0);
  expect((await t.run(ctx => ctx.db.get(projectId)))?.doneTaskCount).toBe(0);
}, 30000);

test("moving a merged task transfers its completed count and preserves the destination status", async () => {
  const { t, user, repoId, userId, projectId } = await fixture();
  const { id, to } = await t.run(async ({ db }) => {
    const id = await db.insert("sessions", {
      repoId, userId, createdBy: userId, projectId, title: "Merged", status: "closed",
      workStatus: "done", prState: "merged", createdAt: 1, updatedAt: 1,
    });
    await db.patch(projectId, { doneTaskCount: 1 });
    const to = await db.insert("projects", { repoId, userId, title: "Next", rawInput: "", doneTaskCount: 0 });
    return { id, to };
  });
  await user.mutation(api.sessions.updateWork, { id, projectId: to });
  const rows = await user.query(api.projects.listStatusesForRepo, { repoId });
  expect(rows.find(row => row.projectId === projectId)?.counts.archived).toBe(0);
  expect(rows.find(row => row.projectId === to)?.counts.archived).toBe(1);
}, 30000);
