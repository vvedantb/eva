import { convexTest } from "convex-test";
import { expect, test } from "bun:test";
import schema from "../convex/schema";
import type { Id } from "../convex/_generated/dataModel";
import type { MutationCtx } from "../convex/_generated/server";
import { buildSessionPrompt } from "../convex/_sessions/sessionPrompt";
import { insertStandaloneSession } from "../convex/_sessions/sessionTask";
import { modules } from "./_helpers/convexModules";

const MODEL = "claude:opus";
const CUSTOM = "Spell colour the British way.";

async function prompt(ctx: MutationCtx, chatId: Id<"sessionChats">) {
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
    model: MODEL,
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
    const session = await ctx.db.get(sessionId);
    if (session?.owner.kind !== "standalone") throw new Error("no task");
    const taskId = session.owner.taskId;
    const BRIEF = "Add a CSV export to the stats page.";
    await ctx.db.patch(taskId, { description: BRIEF });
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

    await ctx.db.patch(taskId, { description: `${BRIEF} Include totals.` });
    expect((await prompt(ctx, chatId)).prompt).toContain("Include totals.");
    await ctx.db.patch(taskId, { description: BRIEF });

    await ctx.db.patch(replyId, { activityLog: "Context compacted" });
    expect((await prompt(ctx, chatId)).prompt).toContain(BRIEF);
  });
});
