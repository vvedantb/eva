import { convexTest } from "convex-test";
import workflow from "@convex-dev/workflow/test";
import { afterEach, beforeEach, describe, expect, test, vi } from "bun:test";
import { api } from "../convex/_generated/api";
import schema from "../convex/schema";
import { drainSteers } from "../convex/_chat/steerClaim";
import { modules } from "./_helpers/convexModules";
import { insertStandaloneSession } from "./_helpers/sessions";

const CLERK_ID = "clerk|thread-steer";
const MODEL = "claude:sonnet";

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["setTimeout"] });
});
afterEach(() => {
  vi.useRealTimers();
});

async function fixture(answering: "this comment" | "something else") {
  const t = convexTest(schema, modules);
  workflow.register(t);
  const ids = await t.run(async (ctx) => {
    const userId = await ctx.db.insert("users", { clerkId: CLERK_ID });
    const repoId = await ctx.db.insert("githubRepos", {
      owner: "eva",
      name: "thread-steer",
      installationId: 1,
      connectedBy: userId,
    });
    const sessionId = await insertStandaloneSession(ctx.db, { repoId, userId, title: "Steer", status: "active" });
    const chatId = await ctx.db.insert("sessionChats", { sessionId, repoId, userId, lastModel: MODEL });
    const answerId = await ctx.db.insert("messages", { parentId: chatId, role: "assistant", content: "", timestamp: 2 });
    const rootId = await ctx.db.insert("messages", {
      parentId: chatId,
      role: "user",
      content: "Make it blue",
      timestamp: 1,
      userId,
      annotation: { element: "div", pagePath: "/" },
      ...(answering === "this comment" ? { answerId } : {}),
    });
    await ctx.db.insert("turns", {
      entityId: chatId,
      sessionId,
      streamingEntityId: String(chatId),
      state: "running",
      open: true,
      turnStartedAt: Date.now(),
      leaseExpiresAt: Date.now() + 120_000,
      leaseGeneration: 1,
      model: MODEL,
      repoId,
      workflowId: "wf-running",
      placeholderMessageId: answerId,
    });
    return { chatId, rootId };
  });
  return { t, asUser: t.withIdentity({ subject: CLERK_ID }), ...ids };
}

async function replyAndClaim(answering: "this comment" | "something else", steer: boolean) {
  const f = await fixture(answering);
  await f.asUser.mutation(api.threads.reply, { rootId: f.rootId, content: "@Eva cancel this", steer });
  return await f.t.run(async (ctx) => {
    const chat = await ctx.db.get(f.chatId);
    if (!chat) throw new Error("chat missing");
    return await drainSteers(ctx, chat, { acceptSteer: true });
  });
}

describe("a steered thread reply", () => {
  test("reaches the turn that is answering the thread, and logs only the person's words", async () => {
    const handoffs = await replyAndClaim("this comment", true);
    expect(handoffs.map((handoff) => handoff.text)).toEqual(["@Eva cancel this"]);
    expect(handoffs[0]?.prompt).toContain("Make it blue");
  });

  test("waits its turn when Eva is working on something else", async () => {
    expect(await replyAndClaim("something else", true)).toEqual([]);
  });

  test("a plain reply never cuts in", async () => {
    expect(await replyAndClaim("this comment", false)).toEqual([]);
  });
});
