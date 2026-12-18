import { convexTest } from "convex-test";
import { expect, test } from "bun:test";
import { projectStatus } from "@eva/shared/projectStatus";
import { api } from "../convex/_generated/api";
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
    await db.insert("sessions", { owner: { kind: "project", projectId }, userId, repoId,
      title: "Coordinator", status: "closed", lastTurnFinishedAt: 50 });
    const statuses: Array<"todo" | "draft" | "in_progress" | "code_review" | "business_review" | "cancelled" | "done"> =
      ["todo", "draft", "in_progress", "code_review", "business_review", "cancelled", "done"];
    for (const status of statuses) {
      const fields = { repoId, projectId, status, createdBy: userId, createdAt: 1, updatedAt: 1, title: status };
      const taskId = await db.insert("agentTasks", fields);
      await db.insert("projectTaskReports", { projectId, taskId, kind: "ask", state: "open", text: "Question", createdAt: 10 });
      await db.insert("agentTasks", { ...fields, prState: "open" });
      await db.insert("agentTasks", { ...fields, prState: "closed" });
      await db.insert("agentTasks", { ...fields, archivedAt: 2 });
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

test("standalone session returns to the inbox after leaving a project", async () => {
  const { t, user, userId, repoId, projectId } = await fixture();
  const { sessionId, readId } = await t.run(async ({ db }) => {
    const taskId = await db.insert("agentTasks", { repoId, title: "Record", createdBy: userId,
      status: "todo", createdAt: 1, updatedAt: 1, origin: "session" });
    const sessionId = await db.insert("sessions", { userId, repoId, title: "Session", status: "closed",
      owner: { kind: "standalone", taskId }, lastTurnFinishedAt: 10 });
    const readId = await db.insert("chatReads", { userId, repoId, parentId: sessionId, lastReadAt: 1 });
    return { sessionId, readId };
  });
  const visible = async () => (await user.query(api.inbox.list, { repoId })).some(row => row.doneChatId === sessionId);
  expect(await visible()).toBe(true);
  const id = await t.run(async ctx => {
    const session = await ctx.db.get(sessionId);
    const project = await ctx.db.get(projectId);
    if (!session || !project) throw new Error("Missing session or project");
    return await moveSessionIntoProject(ctx, { session, project, creator: userId });
  });
  expect((await t.run(ctx => ctx.db.get(readId)))?.inboxNested).toBe(true);
  expect(await visible()).toBe(false);
  await t.run(async ctx => {
    await ctx.db.patch(id, { projectId: undefined });
    await taskLeavesProject(ctx, id);
  });
  expect(await visible()).toBe(true);
}, 30000);
