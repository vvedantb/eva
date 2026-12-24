import { convexTest } from "convex-test";
import workflow from "@convex-dev/workflow/test";
import { afterEach, beforeEach, expect, test, vi } from "bun:test";
import { USAGE_LIMIT_RESUME_PROMPT } from "@eva/shared/agentTurnLimits";
import { api, internal } from "../convex/_generated/api";
import type { Id } from "../convex/_generated/dataModel";
import schema from "../convex/schema";
import { findOpenTurn } from "../convex/_chat/turnStore";
import { modules } from "./_helpers/convexModules";
import { insertStandaloneSession } from "./_helpers/sessions";

const TIMEOUT_MS = 30_000;
const CLERK_ID = "clerk|comment-thread";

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
      owner: "eva",
      name: "comments",
      installationId: 1,
      connectedBy: userId,
    });
    const sessionId = await insertStandaloneSession(ctx.db, {
      repoId,
      userId,
      title: "Comments",
      status: "active",
      sandboxId: "sbx-1",
    });
    const chatId = await ctx.db.insert("sessionChats", { sessionId, repoId, userId });
    return { userId, chatId };
  });

  async function start(content: string, annotated: boolean) {
    await t.run(async (ctx) => {
      const now = Date.now();
      await ctx.db.insert("queuedMessages", {
        parentId: ids.chatId,
        content,
        createdAt: now,
        order: now,
        userId: ids.userId,
        model: "claude:sonnet",
        ...(annotated ? { annotation: { element: "div", pagePath: "/" } } : {}),
      });
    });
    await drain();
  }

  async function drain() {
    await t.mutation(internal._queues.helpers.drainQueueQuietly, { parentId: ids.chatId });
  }

  async function finish(result: { success: true; result: string } | { success: false; error: string }) {
    const turn = await t.run((ctx) => findOpenTurn(ctx, ids.chatId));
    if (!turn) throw new Error("no open turn");
    await t.mutation(internal.sessionWorkflow.saveResult, {
      chatId: ids.chatId,
      turnId: turn._id,
      success: result.success,
      result: result.success ? result.result : null,
      error: result.success ? null : result.error,
      activityLog: null,
    });
  }

  async function rows() {
    return await t.run((ctx) => ctx.db.query("messages").collect());
  }

  async function commentRow() {
    const comment = (await rows()).find((row) => row.annotation !== undefined);
    if (!comment) throw new Error("no comment");
    return comment;
  }

  const asUser = t.withIdentity({ subject: CLERK_ID });
  const latest = (rootId: Id<"messages">) => asUser.query(api.threads.latestAnswer, { rootId });
  return { t, asUser, start, drain, finish, rows, commentRow, latest, ...ids };
}

test(
  "a preview comment is answered in its thread, and a chat message in the chat",
  async () => {
    const f = await fixture();
    await f.start("Make it blue", true);
    const comment = await f.commentRow();
    expect(await f.latest(comment._id)).toEqual({ status: "working" });

    await f.finish({ success: true, result: "It is blue now." });
    expect(await f.latest(comment._id)).toEqual({ status: "done", excerpt: "It is blue now." });
    expect((await f.commentRow()).replyCount).toBe(1);

    await f.start("What changed?", false);
    await f.finish({ success: true, result: "One colour." });
    const answers = (await f.rows()).filter((row) => row.role === "assistant" && row.isSystemAlert !== true);
    expect(answers.map((row) => [row.content, row.replyTo])).toEqual([
      ["It is blue now.", comment._id],
      ["One colour.", undefined],
    ]);
    const notified = await f.t.run((ctx) => ctx.db.query("notifications").collect());
    expect(notified.filter((row) => row.type === "thread_answer")).toHaveLength(1);
  },
  TIMEOUT_MS,
);

test(
  "a usage-limited answer waits in the chat, then the resume answers in the thread",
  async () => {
    const f = await fixture();
    await f.start("Make it blue", true);
    await f.finish({ success: false, error: "You've hit your session limit · resets 4pm (UTC)" });

    const waiting = await f.commentRow();
    expect(waiting.replyCount).toBeUndefined();
    const failed = (await f.rows()).find((row) => row.errorType === "rate_limit");
    expect(failed?.replyTo).toBeUndefined();
    expect(failed?._id).toBe(waiting.answerId);

    await f.t.run(async (ctx) => {
      if (failed) await ctx.db.patch(failed._id, { limitResetAt: 1 });
    });
    await f.drain();
    await f.finish({ success: true, result: "It is blue now." });

    const comment = await f.commentRow();
    const answer = (await f.rows()).find((row) => row.content === "It is blue now.");
    expect(answer?.replyTo).toBe(comment._id);
    expect(comment.answerId).toBe(answer?._id);
    expect(comment.replyCount).toBe(2);
    const chat = (await f.rows()).filter((row) => row.replyTo === undefined && row.isSystemAlert !== true);
    expect(chat.map((row) => row._id)).toEqual([comment._id]);
    expect((await f.rows()).some((row) => row.content === USAGE_LIMIT_RESUME_PROMPT)).toBe(false);
  },
  TIMEOUT_MS,
);
