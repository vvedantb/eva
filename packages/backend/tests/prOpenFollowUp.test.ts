import { convexTest } from "convex-test";
import workflow from "@convex-dev/workflow/test";
import { afterEach, beforeEach, expect, test, vi } from "bun:test";
import { internal } from "../convex/_generated/api";
import { openSessionChatTurn } from "../convex/_chat/turnStore";
import schema from "../convex/schema";
import { DEFAULT_AI_MODEL } from "../convex/validators";
import { modules } from "./_helpers/convexModules";
import { createProjectSession, sessionAndChat } from "./_helpers/projectSessions";

const prUrl = (n: number) => `https://github.com/vvedantb/eva/pull/${n}`;

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["setTimeout"] });
});
afterEach(() => {
  vi.useRealTimers();
});

test("merging a PR drops only its own queued open-PR follow-up", async () => {
  const t = convexTest(schema, modules);
  workflow.register(t);
  const sessionId = await t.run(async (ctx) => {
    const userId = await ctx.db.insert("users", { clerkId: "clerk|pr-follow-up" });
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
    const id = await createProjectSession(ctx, {
      repoId,
      projectId,
      title: "Filters",
      workStatus: "in_progress",
      approvedAt: 1,
      createdBy: userId,
    });
    const { mainChat } = await sessionAndChat(ctx, id);
    const placeholderMessageId = await ctx.db.insert("messages", {
      parentId: mainChat._id,
      role: "assistant",
      content: "",
      timestamp: Date.now(),
    });
    await openSessionChatTurn(ctx, {
      chatId: mainChat._id,
      sessionId: id,
      streamingEntityId: String(mainChat._id),
      model: DEFAULT_AI_MODEL,
      repoId,
      placeholderMessageId,
    });
    return id;
  });
  const queued = () =>
    t.run(async (ctx) =>
      (await ctx.db.query("queuedMessages").collect()).map((row) => row.content.split(" ")[1]),
    );

  for (const n of [1, 2]) {
    await t.mutation(internal.taskWorkflow.recordManualTaskPr, {
      sessionId,
      prUrl: prUrl(n),
      draft: false,
      title: "Filters",
    });
  }
  expect(await queued()).toEqual([prUrl(1), prUrl(2)]);

  await t.mutation(internal.githubWebhook.handlePullRequestEvent, {
    prUrl: prUrl(1),
    action: "closed",
    merged: true,
  });
  expect(await queued()).toEqual([prUrl(2)]);
}, 30_000);
