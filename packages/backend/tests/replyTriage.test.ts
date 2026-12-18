import { convexTest } from "convex-test";
import workflow from "@convex-dev/workflow/test";
import { afterEach, beforeEach, describe, expect, mock, test, vi } from "bun:test";
import { api, internal } from "../convex/_generated/api";
import type { Id } from "../convex/_generated/dataModel";
import type { EvaluateInputRaw, EvaluateOutcome } from "../convex/_jev/schema";
import schema from "../convex/schema";
import { EVA_MENTION_ID } from "@eva/shared";
import { modules } from "./_helpers/convexModules";

const jevCalls: EvaluateInputRaw[] = [];
let jevVerdict = "reply";

mock.module("../convex/_jev/client", () => ({
  evaluateDecision: async (input: EvaluateInputRaw): Promise<EvaluateOutcome> => {
    jevCalls.push(input);
    return {
      ok: true,
      model: "typesafe-ai/jev",
      answers: {
        verdict: {
          type: "choice",
          choice: jevVerdict,
          probabilities: { [jevVerdict]: 0.9 },
        },
        kind: { type: "choice", choice: "task" },
      },
      usage: { inputTokens: 900, outputTokens: 10, totalTokens: 910 },
      warnings: [],
      metadata: null,
    };
  },
}));

const TIMEOUT_MS = 30_000;
const AUTHOR = "clerk|triage-author";
const TEAMMATE = "clerk|triage-teammate";

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["setTimeout"] });
  jevCalls.length = 0;
  jevVerdict = "reply";
});
afterEach(() => {
  vi.useRealTimers();
});

async function groupChat({ triage }: { triage: boolean }) {
  const t = convexTest(schema, modules);
  workflow.register(t);
  const ids = await t.run(async (ctx) => {
    const now = Date.now();
    const authorId = await ctx.db.insert("users", { clerkId: AUTHOR, fullName: "Ana Author" });
    const teammateId = await ctx.db.insert("users", { clerkId: TEAMMATE, fullName: "Tom Mate" });
    const teamId = await ctx.db.insert("teams", { name: "Eva", createdBy: authorId, createdAt: now });
    for (const userId of [authorId, teammateId]) {
      await ctx.db.insert("teamMembers", { teamId, userId, role: "member", joinedAt: now });
    }
    const repoId = await ctx.db.insert("githubRepos", {
      owner: "vvedantb",
      name: "eva",
      installationId: 1,
      connectedBy: authorId,
      teamId,
    });
    const projectId = await ctx.db.insert("projects", {
      repoId,
      userId: authorId,
      title: "Checkout",
      rawInput: "Checkout",
      numId: 1,
      ...(triage ? { replyTriage: true as const } : {}),
    });
    return { authorId, teammateId, projectId };
  });
  const { sessionId, chatId } = await t
    .withIdentity({ subject: AUTHOR })
    .mutation(api.sessions.ensureOwned, { owner: { kind: "project", projectId: ids.projectId } });
  await t.run(async (ctx) => {
    await ctx.db.patch(sessionId, { status: "active", sandboxId: "sbx-test" });
    await ctx.db.patch(chatId, { posterIds: [ids.authorId] });
    await ctx.db.insert("messages", {
      parentId: chatId,
      role: "assistant",
      content: "Planned the work.",
      timestamp: Date.now(),
    });
  });
  return { t, chatId, ...ids };
}

type Chat = Awaited<ReturnType<typeof groupChat>>;

async function post(chat: Chat, clerkUserId: string, message: string) {
  await chat.t.withIdentity({ subject: clerkUserId }).mutation(api.chats.send, {
    timeZone: "UTC",
    target: chat.chatId,
    message,
  });
  return await chat.t.run(async (ctx) => {
    const rows = await ctx.db
      .query("messages")
      .withIndex("by_parent", (q) => q.eq("parentId", chat.chatId))
      .collect();
    const row = rows.filter((r) => r.role === "user").at(-1);
    if (!row) throw new Error("no user row");
    return row._id;
  });
}

const runTriage = (chat: Chat, messageId: Id<"messages">) =>
  chat.t.action(internal._replyTriage.run.triage, { messageId });

const rowState = (chat: Chat, messageId: Id<"messages">) =>
  chat.t.run(async (ctx) => {
    const row = await ctx.db.get(messageId);
    const turns = await ctx.db
      .query("turns")
      .withIndex("by_entity_open", (q) => q.eq("entityId", chat.chatId))
      .collect();
    const users = (
      await ctx.db
        .query("messages")
        .withIndex("by_parent", (q) => q.eq("parentId", chat.chatId))
        .collect()
    ).filter((r) => r.role === "user").length;
    return {
      triage: row?.replyTriage?.state ?? "none",
      quiet: row?.quiet === true,
      turns: turns.length,
      users,
    };
  });

describe("Jev reply triage in a group project chat", () => {
  test(
    "reply wakes Eva on the message itself: no second bubble",
    async () => {
      const chat = await groupChat({ triage: true });
      const id = await post(chat, TEAMMATE, "Can you split checkout into tasks?");
      expect(await rowState(chat, id)).toMatchObject({ triage: "pending", quiet: true, turns: 0 });
      await runTriage(chat, id);
      expect(jevCalls).toHaveLength(1);
      expect(await rowState(chat, id)).toEqual({ triage: "reply", quiet: false, turns: 1, users: 1 });
    },
    TIMEOUT_MS,
  );

  test(
    "offer shows Ask Eva and wakes nobody until someone taps it",
    async () => {
      const chat = await groupChat({ triage: true });
      jevVerdict = "offer";
      const id = await post(chat, TEAMMATE, "Not sure checkout should go first");
      await runTriage(chat, id);
      expect(await rowState(chat, id)).toMatchObject({ triage: "offer", quiet: true, turns: 0 });
      await chat.t.withIdentity({ subject: AUTHOR }).mutation(api.replyTriage.askEva, { messageId: id });
      expect(await rowState(chat, id)).toEqual({ triage: "asked", quiet: false, turns: 1, users: 1 });
    },
    TIMEOUT_MS,
  );

  test(
    "ignore stays quiet",
    async () => {
      const chat = await groupChat({ triage: true });
      jevVerdict = "ignore";
      const id = await post(chat, TEAMMATE, "Thanks Ana, lunch?");
      await runTriage(chat, id);
      expect(await rowState(chat, id)).toMatchObject({ triage: "ignore", quiet: true, turns: 0 });
    },
    TIMEOUT_MS,
  );

  test(
    "@Eva bypasses Jev and wakes her at once",
    async () => {
      const chat = await groupChat({ triage: true });
      const id = await post(chat, TEAMMATE, `@[Eva](${EVA_MENTION_ID}) plan checkout`);
      expect(await rowState(chat, id)).toMatchObject({ triage: "none", quiet: false, turns: 1 });
      expect(jevCalls).toHaveLength(0);
    },
    TIMEOUT_MS,
  );

  test(
    "setting off: today's quiet message, no Jev call",
    async () => {
      const chat = await groupChat({ triage: false });
      const id = await post(chat, TEAMMATE, "Can you split checkout into tasks?");
      expect(await rowState(chat, id)).toMatchObject({ triage: "none", quiet: true, turns: 0 });
      expect(jevCalls).toHaveLength(0);
    },
    TIMEOUT_MS,
  );

  test(
    "quick messages make one Jev call on the newest, which reads both",
    async () => {
      const chat = await groupChat({ triage: true });
      const first = await post(chat, TEAMMATE, "Checkout copy is off");
      const second = await post(chat, AUTHOR, "Can you fix it?");
      await runTriage(chat, first);
      expect(jevCalls).toHaveLength(0);
      expect((await rowState(chat, first)).triage).toBe("superseded");
      await runTriage(chat, second);
      expect(jevCalls).toHaveLength(1);
      expect(JSON.stringify(jevCalls[0]?.state)).toContain("Checkout copy is off");
      expect(await rowState(chat, second)).toMatchObject({ triage: "reply", turns: 1 });
    },
    TIMEOUT_MS,
  );
});
