import { convexTest } from "convex-test";
import { expect, test } from "bun:test";
import schema from "../convex/schema";
import type { Id } from "../convex/_generated/dataModel";
import type { MutationCtx } from "../convex/_generated/server";
import { buildSessionPrompt } from "../convex/_sessions/sessionPrompt";
import { insertStandaloneSession } from "./_helpers/sessions";
import { modules } from "./_helpers/convexModules";
import type { AIModel } from "../convex/validators";

const MODEL = "claude:opus";
const CUSTOM = "Spell colour the British way.";

async function prompt(
  ctx: MutationCtx,
  chatId: Id<"sessionChats">,
  model: AIModel = MODEL,
) {
  const chat = await ctx.db.get(chatId);
  if (!chat) throw new Error("chat missing");
  const session = await ctx.db.get(chat.sessionId);
  if (!session) throw new Error("session missing");
  const repo = await ctx.db.get(session.repoId);
  if (!repo) throw new Error("repo missing");
  return await buildSessionPrompt(ctx, {
    session,
    chat,
    repo,
    user: await ctx.db.get(session.userId),
    message: "next ask",
    model,
  });
}

test("chat follow-ups hold settings until they change or the context is summarised", async () => {
  const t = convexTest(schema, modules);
  await t.run(async (ctx) => {
    const userId = await ctx.db.insert("users", {
      clerkId: "held-instructions",
      customInstructions: CUSTOM,
    });
    const repoId = await ctx.db.insert("githubRepos", {
      owner: "vvedantb",
      name: "eva",
      installationId: 1,
      connectedBy: userId,
      systemPrompt: "Repo rule.",
    });
    const sessionId = await insertStandaloneSession(ctx.db, {
      repoId,
      userId,
      createdBy: userId,
      title: "Held settings",
      status: "closed",
      numId: 1,
    });
    const chatId = await ctx.db.insert("sessionChats", { sessionId, repoId, userId });
    await ctx.db.insert("messages", { parentId: chatId, role: "user", content: "first ask", timestamp: 1 });

    const first = await prompt(ctx, chatId);
    expect(first.prompt).toContain(CUSTOM);
    expect(first.coordinatorContext?.instructionsHash).toBeDefined();
    await ctx.db.patch(chatId, {
      coordinatorContext: { ...first.coordinatorContext, fromTime: 0 },
    });
    const replyId = await ctx.db.insert("messages", {
      parentId: chatId,
      role: "assistant",
      content: "done",
      timestamp: 2,
      finishedAt: 3,
    });
    await ctx.db.insert("messages", { parentId: chatId, role: "user", content: "next ask", timestamp: 4 });

    const held = await prompt(ctx, chatId);
    expect(held.prompt).not.toContain(CUSTOM);
    expect(held.prompt).not.toContain("Repo rule.");

    await ctx.db.patch(userId, { customInstructions: `${CUSTOM} Be brief.` });
    expect((await prompt(ctx, chatId)).prompt).toContain("Be brief.");
    await ctx.db.patch(userId, { customInstructions: CUSTOM });

    await ctx.db.patch(replyId, { activityLog: "Context compacted" });
    const resent = await prompt(ctx, chatId);
    expect(resent.prompt).toContain(CUSTOM);
    expect(resent.prompt).toContain("Repo rule.");
  });
});

test("a task chat holds its description until it changes or the context is summarised", async () => {
  const t = convexTest(schema, modules);
  await t.run(async (ctx) => {
    const userId = await ctx.db.insert("users", { clerkId: "held-brief" });
    const repoId = await ctx.db.insert("githubRepos", {
      owner: "vvedantb",
      name: "eva",
      installationId: 1,
      connectedBy: userId,
    });
    const sessionId = await insertStandaloneSession(ctx.db, {
      repoId,
      userId,
      createdBy: userId,
      title: "Held brief",
      status: "closed",
      numId: 2,
    });
    const BRIEF = "Add a CSV export to the stats page.";
    await ctx.db.patch(sessionId, { description: BRIEF });
    const chatId = await ctx.db.insert("sessionChats", { sessionId, repoId, userId });
    await ctx.db.insert("messages", { parentId: chatId, role: "user", content: "start", timestamp: 1 });

    const first = await prompt(ctx, chatId);
    expect(first.prompt).toContain(BRIEF);
    await ctx.db.patch(chatId, {
      coordinatorContext: { ...first.coordinatorContext, fromTime: 0 },
    });
    const replyId = await ctx.db.insert("messages", {
      parentId: chatId,
      role: "assistant",
      content: "done",
      timestamp: 2,
      finishedAt: 3,
    });
    await ctx.db.insert("messages", { parentId: chatId, role: "user", content: "next ask", timestamp: 4 });

    expect((await prompt(ctx, chatId)).prompt).not.toContain(BRIEF);

    await ctx.db.patch(sessionId, { description: `${BRIEF} Include totals.` });
    expect((await prompt(ctx, chatId)).prompt).toContain("Include totals.");
    await ctx.db.patch(sessionId, { description: BRIEF });

    await ctx.db.patch(replyId, { activityLog: "Context compacted" });
    expect((await prompt(ctx, chatId)).prompt).toContain(BRIEF);
  });
});

const APP_RULES = "## App dev server";
const STANDARD_RULES = "## Browser, recordings and screenshots:";

test.each<{ model: AIModel; standardRulesInTurn: boolean }>([
  { model: MODEL, standardRulesInTurn: false },
  { model: "codex:gpt-5.6-sol", standardRulesInTurn: true },
])("$model follow-ups repeat Eva's rules only when they changed", async ({ model, standardRulesInTurn }) => {
  const t = convexTest(schema, modules);
  await t.run(async (ctx) => {
    const userId = await ctx.db.insert("users", { clerkId: "held-platform" });
    const repoId = await ctx.db.insert("githubRepos", {
      owner: "vvedantb",
      name: "eva",
      installationId: 1,
      connectedBy: userId,
      devPort: 3000,
    });
    const sessionId = await insertStandaloneSession(ctx.db, {
      repoId,
      userId,
      createdBy: userId,
      title: "Held rules",
      status: "closed",
      numId: 3,
    });
    const chatId = await ctx.db.insert("sessionChats", { sessionId, repoId, userId });
    await ctx.db.insert("messages", { parentId: chatId, role: "user", content: "first ask", timestamp: 1, model });
    const first = await prompt(ctx, chatId, model);
    expect(first.prompt).toContain(APP_RULES);
    expect(first.prompt.includes(STANDARD_RULES)).toBe(standardRulesInTurn);
    await ctx.db.insert("messages", {
      parentId: chatId,
      role: "assistant",
      content: "done",
      timestamp: 2,
      finishedAt: 3,
    });
    await ctx.db.insert("messages", { parentId: chatId, role: "user", content: "next ask", timestamp: 4, model });

    const neverRecorded = await prompt(ctx, chatId, model);
    expect(neverRecorded.prompt).toContain(APP_RULES);
    expect(neverRecorded.prompt.includes(STANDARD_RULES)).toBe(standardRulesInTurn);

    await ctx.db.patch(chatId, {
      coordinatorContext: { ...first.coordinatorContext, fromTime: 0 },
    });
    await ctx.db.patch(sessionId, { prUrl: "https://github.com/vvedantb/eva/pull/1" });
    const held = await prompt(ctx, chatId, model);
    expect(held.prompt).not.toContain(APP_RULES);
    expect(held.prompt).not.toContain(STANDARD_RULES);

    await ctx.db.patch(repoId, { devPort: 4000 });
    const changed = await prompt(ctx, chatId, model);
    expect(changed.prompt).toContain("on port 4000");
    expect(changed.prompt).toContain("replace the copies earlier");
  });
});

test("the turn after a merge names the new branch, and only an unmerged PR gets the side-branch rule", async () => {
  const SIDE_BRANCH_RULE = "put the new work on a side branch";
  const prUrl = "https://github.com/vvedantb/eva/pull/7";
  const t = convexTest(schema, modules);
  await t.run(async (ctx) => {
    const userId = await ctx.db.insert("users", { clerkId: "merged-pr" });
    const repoId = await ctx.db.insert("githubRepos", {
      owner: "vvedantb",
      name: "eva",
      installationId: 1,
      connectedBy: userId,
    });
    const sessionId = await insertStandaloneSession(ctx.db, {
      repoId,
      userId,
      createdBy: userId,
      title: "Merged PR",
      status: "closed",
      numId: 4,
      branchName: "eva/session-abc",
      prUrl,
    });
    const chatId = await ctx.db.insert("sessionChats", { sessionId, repoId, userId });
    await ctx.db.insert("pullRequests", {
      repoId,
      prUrl,
      prNumber: 7,
      headBranch: "eva/session-abc",
      state: "merged",
      primary: true,
      origin: "eva",
      owner: { kind: "session", sessionId },
      createdAt: 0,
      updatedAt: 0,
    });

    expect((await prompt(ctx, chatId)).prompt).toContain(SIDE_BRANCH_RULE);

    await ctx.db.patch(sessionId, { branchName: "eva/session-abc-2" });
    const moved = await prompt(ctx, chatId);
    expect(moved.prompt).toContain('Eva started the new branch "eva/session-abc-2"');
    expect(moved.prompt).not.toContain(SIDE_BRANCH_RULE);
  });
});
