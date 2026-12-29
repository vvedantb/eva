import { openTurn } from "../convex/_chat/turnStore";
import { convexTest } from "convex-test";
import { describe, expect, test } from "bun:test";
import { api } from "../convex/_generated/api";
import schema from "../convex/schema";
import { detachPendingQuestions } from "../convex/pendingQuestions";
import { modules } from "./_helpers/convexModules";
import { insertStandaloneSession } from "./_helpers/sessions";

const TIMEOUT_MS = 30_000;
const CLERK_ID = "clerk|question-outlives-turn";
const PAYLOAD = JSON.stringify({
  questions: [{ question: "Which?", header: "Pick", multiSelect: false, options: [{ label: "A", description: "First" }] }],
});

async function fixture() {
  const t = convexTest(schema, modules);
  const ids = await t.run(async (ctx) => {
    const userId = await ctx.db.insert("users", { clerkId: CLERK_ID });
    const repoId = await ctx.db.insert("githubRepos", {
      owner: "vvedantb",
      name: "eva",
      installationId: 1,
      connectedBy: userId,
    });
    const sessionId = await insertStandaloneSession(ctx.db, {
      repoId,
      userId,
      title: "Asks a question",
      status: "active",
      numId: 1,
    });
    const chatId = await ctx.db.insert("sessionChats", {
      sessionId,
      repoId,
      userId,
    });
    const messageId = await ctx.db.insert("messages", {
      parentId: chatId,
      role: "assistant",
      content: "Which one?",
      timestamp: Date.now(),
    });
    return { chatId, messageId, sessionId, repoId };
  });
  return { t, asUser: t.withIdentity({ subject: CLERK_ID }), ...ids };
}

describe("a blocking question outlives its turn", () => {
  test("a running turn enters the Inbox only while its question waits", async () => {
    const f = await fixture();
    await f.t.run(ctx => openTurn(ctx, {
      entityId: f.chatId, streamingEntityId: String(f.chatId),
      sessionId: f.sessionId, repoId: f.repoId, model: "claude:opus",
    }));
    const waiting = () => f.asUser.query(api.needsYou.list, {});
    expect(await waiting()).toEqual([]);
    const args = { entityId: f.chatId, toolUseId: "tool-1" };
    await f.asUser.mutation(api.pendingQuestions.post, { ...args, payload: PAYLOAD });
    expect((await waiting()).map(row => row.detail)).toEqual(["Which?"]);
    await f.asUser.mutation(api.pendingQuestions.release, args);
    expect(await waiting()).toEqual([]);
  }, TIMEOUT_MS);

  test(
    "release drops an unanswered question",
    async () => {
      const f = await fixture();
      const args = { entityId: f.chatId, toolUseId: "tool-1" };
      await f.asUser.mutation(api.pendingQuestions.post, {
        ...args,
        payload: PAYLOAD,
      });
      expect(
        await f.asUser.mutation(api.pendingQuestions.release, args),
      ).toEqual({ answer: null });
      expect(
        await f.asUser.query(api.pendingQuestions.getActive, {
          entityId: f.chatId,
        }),
      ).toBeNull();
    },
    TIMEOUT_MS,
  );

  test(
    "release still claims an answer that landed at the deadline",
    async () => {
      const f = await fixture();
      const args = { entityId: f.chatId, toolUseId: "tool-1" };
      await f.asUser.mutation(api.pendingQuestions.post, {
        ...args,
        payload: PAYLOAD,
      });
      await f.asUser.mutation(api.pendingQuestions.answer, {
        ...args,
        answer: '{"Which?":"A"}',
      });
      expect(
        await f.asUser.mutation(api.pendingQuestions.release, args),
      ).toEqual({ answer: '{"Which?":"A"}' });
    },
    TIMEOUT_MS,
  );

  test(
    "detach moves the question onto the asker's message",
    async () => {
      const f = await fixture();
      await f.asUser.mutation(api.pendingQuestions.post, {
        entityId: f.chatId,
        toolUseId: "tool-1",
        payload: PAYLOAD,
      });
      const after = await f.t.run(async (ctx) => {
        await detachPendingQuestions(ctx.db, String(f.chatId));
        return {
          message: await ctx.db.get(f.messageId),
          rows: await ctx.db.query("pendingQuestions").collect(),
        };
      });
      expect(after.message?.pendingQuestion).toBe(PAYLOAD);
      expect(after.rows).toHaveLength(0);
    },
    TIMEOUT_MS,
  );

  test(
    "detach keeps the newest of several open questions",
    async () => {
      const f = await fixture();
      const newest = JSON.stringify({
        questions: [{ question: "Newest?", options: [{ label: "B" }] }],
      });
      const message = await f.t.run(async (ctx) => {
        const entityId = String(f.chatId);
        const rows = [
          { toolUseId: "tool-1", payload: PAYLOAD, createdAt: 1_000 },
          { toolUseId: "tool-2", payload: newest, createdAt: 3_000 },
          { toolUseId: "tool-3", payload: PAYLOAD, createdAt: 2_000 },
        ];
        for (const row of rows) {
          await ctx.db.insert("pendingQuestions", { entityId, ...row });
        }
        await detachPendingQuestions(ctx.db, entityId);
        return await ctx.db.get(f.messageId);
      });
      expect(message?.pendingQuestion).toBe(newest);
    },
    TIMEOUT_MS,
  );

  test(
    "detach drops the question once the user has written since",
    async () => {
      const f = await fixture();
      await f.asUser.mutation(api.pendingQuestions.post, {
        entityId: f.chatId,
        toolUseId: "tool-1",
        payload: PAYLOAD,
      });
      const after = await f.t.run(async (ctx) => {
        await ctx.db.insert("messages", {
          parentId: f.chatId,
          role: "user",
          content: "never mind",
          timestamp: Date.now(),
        });
        await detachPendingQuestions(ctx.db, String(f.chatId));
        return {
          message: await ctx.db.get(f.messageId),
          rows: await ctx.db.query("pendingQuestions").collect(),
        };
      });
      expect(after.message?.pendingQuestion).toBeUndefined();
      expect(after.rows).toHaveLength(0);
    },
    TIMEOUT_MS,
  );
});

describe("an answer is taken once and never lost", () => {
  async function asked() {
    const f = await fixture();
    const args = { entityId: String(f.chatId), toolUseId: "tool-1" };
    const post = () =>
      f.asUser.mutation(api.pendingQuestions.post, { ...args, payload: PAYLOAD });
    const answer = (choice: string) =>
      f.asUser.mutation(api.pendingQuestions.answer, {
        ...args,
        answer: JSON.stringify({ "Which?": choice }),
      });
    const claim = () => f.asUser.mutation(api.pendingQuestions.claimAnswer, args);
    await post();
    return { ...f, args, post, answer, claim };
  }

  test(
    "a claim repeated after its reply was lost gets the same answer",
    async () => {
      const f = await asked();
      await f.answer("A");
      const first = await f.claim();
      expect(await f.claim()).toEqual(first);
      const log = await f.t.run((ctx) => ctx.db.query("chatLogEntries").collect());
      expect(log.filter((entry) => entry.kind === "question")).toHaveLength(1);
    },
    TIMEOUT_MS,
  );

  test(
    "a post repeated after its reply was lost keeps the answer",
    async () => {
      const f = await asked();
      await f.answer("A");
      await f.post();
      expect(await f.claim()).toEqual({ answer: '{"Which?":"A"}' });
    },
    TIMEOUT_MS,
  );

  test(
    "a second answer is refused and the first one stands",
    async () => {
      const f = await asked();
      await f.answer("A");
      await expect(f.answer("B")).rejects.toThrow("already answered");
      expect(await f.claim()).toEqual({ answer: '{"Which?":"A"}' });
    },
    TIMEOUT_MS,
  );

  test(
    "an answer to a question that has closed is refused",
    async () => {
      const f = await asked();
      await f.asUser.mutation(api.pendingQuestions.release, f.args);
      await expect(f.answer("A")).rejects.toThrow("no longer open");
    },
    TIMEOUT_MS,
  );

  test(
    "a stop after the claim does not ask the question again",
    async () => {
      const f = await asked();
      await f.answer("A");
      await f.claim();
      await f.t.run((ctx) => detachPendingQuestions(ctx.db, f.args.entityId));
      const message = await f.t.run((ctx) => ctx.db.get(f.messageId));
      expect(message?.pendingQuestion).toBeUndefined();
    },
    TIMEOUT_MS,
  );
});
