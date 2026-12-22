import { convexTest } from "convex-test";
import workflow from "@convex-dev/workflow/test";
import { afterEach, beforeEach, expect, test, vi } from "bun:test";
import { api, internal } from "../convex/_generated/api";
import type { MutationCtx } from "../convex/_generated/server";
import schema from "../convex/schema";
import { DEFAULT_AI_MODEL } from "../convex/validators";
import { closeOpenTurn, openSessionChatTurn } from "../convex/_chat/turnStore";
import { drainSessionChatQueues } from "../convex/_queues/helpers";
import { ensureOwnerChat } from "../convex/_sessions/ownedSession";
import { resolveProjectBranchName } from "../convex/_git/branchNames";
import { createProjectSession, sessionAndChat } from "./_helpers/projectSessions";
import { modules } from "./_helpers/convexModules";

const CLERK_ID = "clerk|brief-queue";
const PR_URL = "https://github.com/vvedantb/eva/pull/1";

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["setTimeout"] });
});
afterEach(() => {
  vi.useRealTimers();
});

async function fixture() {
  const t = convexTest(schema, modules);
  workflow.register(t);
  const ids = await t.run(async (ctx) => {
    const userId = await ctx.db.insert("users", { clerkId: CLERK_ID });
    const repoId = await ctx.db.insert("githubRepos", {
      owner: "vvedantb",
      name: "eva",
      installationId: 1,
      connectedBy: userId,
    });
    const projectId = await ctx.db.insert("projects", {
      repoId,
      userId,
      title: "Project",
      rawInput: "Project",
      numId: 1,
    });
    const taskId = await createProjectSession(ctx, {
      repoId,
      projectId,
      title: "Filters",
      workStatus: "in_progress",
      approvedAt: 1,
      createdBy: userId,
    });
    await ctx.db.patch(taskId, { status: "active" });
    const { mainChat } = await sessionAndChat(ctx, taskId);
    await openSessionChatTurn(ctx, {
      chatId: mainChat._id,
      sessionId: taskId,
      streamingEntityId: String(mainChat._id),
      model: DEFAULT_AI_MODEL,
      repoId,
    });
    return { userId, repoId, projectId, taskId, taskChatId: mainChat._id };
  });
  const queue = (
    ctx: MutationCtx,
    order: number,
    content: string,
    row: { brief?: true; system?: true },
  ) =>
    ctx.db.insert("queuedMessages", {
      parentId: ids.taskChatId,
      content,
      createdAt: order,
      order,
      userId: ids.userId,
      model: DEFAULT_AI_MODEL,
      ...(row.brief
        ? {
            taskRun: { mode: "implementation" as const },
            coordinatorLink: {
              projectId: ids.projectId,
              sessionId: ids.taskId,
              direction: "to_task" as const,
            },
          }
        : {}),
      ...(row.system ? { systemSender: { kind: "agent" as const, name: "Eva" } } : {}),
    });
  const finishTurn = () =>
    t.run(async (ctx) => {
      await closeOpenTurn(ctx, ids.taskChatId, "done");
      await drainSessionChatQueues(ctx, ids.taskId, ids.taskChatId);
      const [queued, turns] = await Promise.all([
        ctx.db
          .query("queuedMessages")
          .withIndex("by_parent_and_order", (q) => q.eq("parentId", ids.taskChatId))
          .collect(),
        ctx.db.query("turns").collect(),
      ]);
      const open = turns.find((turn) => turn.open && turn.entityId === ids.taskChatId);
      return { prompt: open?.prompt ?? "", queued: queued.map((row) => row.content) };
    });
  return { t, asUser: t.withIdentity({ subject: CLERK_ID }), queue, finishTurn, ...ids };
}

test("waiting briefs run in one turn, and none passes a person's message", async () => {
  const f = await fixture();
  await f.t.run(async (ctx) => {
    await f.queue(ctx, 1, "Move the button", { brief: true });
    await f.queue(ctx, 2, "PR is open", { system: true });
    await f.queue(ctx, 3, "Bigger button", { brief: true });
    await f.queue(ctx, 4, "What changed?", {});
    await f.queue(ctx, 5, "Red button", { brief: true });
  });
  const { prompt, queued } = await f.finishTurn();
  expect(prompt.indexOf("Move the button")).toBeGreaterThan(-1);
  expect(prompt.indexOf("Bigger button")).toBeGreaterThan(prompt.indexOf("Move the button"));
  expect(queued).toEqual(["PR is open", "What changed?", "Red button"]);
}, 30_000);

test("a comment's work goes queued, building, merged, in preview", async () => {
  const f = await fixture();
  const { chatId, branch } = await f.t.run(async (ctx) => {
    const project = await ctx.db.get(f.projectId);
    if (!project) throw new Error("project missing");
    const { session, chat } = await ensureOwnerChat(ctx, { kind: "project", project });
    const placeholderMessageId = await ctx.db.insert("messages", {
      parentId: chat._id,
      role: "assistant",
      content: "On it",
      timestamp: 2,
    });
    await ctx.db.insert("messages", {
      parentId: chat._id,
      role: "user",
      content: "Bigger button",
      timestamp: 1,
      userId: f.userId,
      annotation: { element: "div", pagePath: "/finder" },
      answerId: placeholderMessageId,
    });
    await openSessionChatTurn(ctx, {
      chatId: chat._id,
      sessionId: session._id,
      streamingEntityId: String(chat._id),
      model: DEFAULT_AI_MODEL,
      repoId: f.repoId,
      placeholderMessageId,
    });
    await f.queue(ctx, 1, "Bigger button", { brief: true });
    return { chatId: chat._id, branch: resolveProjectBranchName(f.projectId, project) };
  });
  const work = async () => {
    const [comment] = await f.asUser.query(api.previewComments.list, { chatId });
    return comment?.kind === "message" ? comment.work : undefined;
  };

  await f.t.mutation(internal._projects.exchange.recordCoordinatorSend, {
    projectId: f.projectId,
    sessionId: f.taskId,
    message: "Bigger button",
  });
  expect(await work()).toBe("queued");

  await f.finishTurn();
  expect(await work()).toBe("building");

  await f.t.mutation(internal.taskWorkflow.recordManualTaskPr, {
    sessionId: f.taskId,
    prUrl: PR_URL,
    draft: false,
  });
  await f.t.mutation(internal.githubWebhook.handlePullRequestEvent, {
    prUrl: PR_URL,
    action: "closed",
    merged: true,
    baseBranch: branch,
  });
  expect(await work()).toBe("merged");

  await f.t.run((ctx) =>
    ctx.db.patch(f.projectId, { preview: { kind: "syncing", attempt: 1, startedAt: 1 } }),
  );
  await f.t.mutation(internal._projects.preview.finishPreviewSync, {
    projectId: f.projectId,
    attempt: 1,
    outcome: { kind: "ready", commit: "abc" },
  });
  expect(await work()).toBe("in_preview");
}, 30_000);
