import { convexTest } from "convex-test";
import { describe, expect, test } from "bun:test";
import fc from "fast-check";
import { isPlainTextReply } from "@eva/shared/evaReply";
import { nextTranscriptFeed, transcriptOpenArgs, transcriptRanges, type TranscriptFeed } from "@eva/shared/chatTranscript";
import { logWithRowAnswers } from "@eva/shared/pendingQuestion";
import type { FunctionReturnType } from "convex/server";
import { deleteChatRows } from "../convex/_sessionChats/purge";
import { writeAssistantTurnResult } from "../convex/_chat/chatResult";
import { lostActivityContext, transcriptLogFields } from "../convex/_messages/activityLog";
import { api, internal } from "../convex/_generated/api";
import type { Id } from "../convex/_generated/dataModel";
import schema from "../convex/schema";
import { modules } from "./_helpers/convexModules";

const agentId = fc.constantFrom("agent-a", "agent-b", "agent-c");
const step = fc.record(
  {
    type: fc.constantFrom("bash", "edit", "response", "thinking", "reasoning", "subtask", "question", "todos"),
    label: fc.constantFrom("Thinking...", "Ran a command", "Asked"),
    status: fc.constantFrom("complete", "active"),
    toolUseId: agentId,
    parentToolUseId: agentId,
    output: fc.record({ text: fc.string() }),
    questions: fc.constant([{ question: "Which?", options: [] }]),
  },
  { requiredKeys: ["type", "label", "status"] },
);

describe("transcriptLogFields", () => {
  test("a folded row answers every question the full log answered", () => {
    let folded = 0;
    fc.assert(
      fc.property(fc.array(step, { maxLength: 8 }), (steps) => {
        const full = JSON.stringify(steps);
        const row = transcriptLogFields({ activityLog: full, finishedAt: 1 }, false);
        if (row.stepsFolded) folded += 1;
        const reply = { content: "Done" };
        expect(isPlainTextReply({ ...reply, ...row })).toBe(isPlainTextReply({ ...reply, activityLog: full }));
        const kept: typeof steps = JSON.parse(row.activityLog ?? "[]");
        const questions = (list: typeof steps) =>
          list.filter((entry) => entry.type === "question").map(({ output: _output, ...entry }) => entry);
        expect(questions(kept).map((entry) => entry.questions)).toEqual(questions(steps).map((entry) => entry.questions));
        for (const id of ["agent-a", "agent-b", "agent-c"]) {
          const holds = (list: typeof steps) =>
            list.some((entry) => entry.parentToolUseId === id || (entry.type === "subtask" && entry.toolUseId === id));
          expect(holds(kept)).toBe(holds(steps));
        }
      }),
      { numRuns: 2000 },
    );
    expect(folded).toBeGreaterThan(500);
  });

  test("steps the reader sees at once are not folded", () => {
    const activityLog = JSON.stringify([{ type: "bash", label: "Ran", status: "complete" }]);
    expect(transcriptLogFields({ activityLog }, false)).toEqual({ activityLog });
    expect(transcriptLogFields({ activityLog, finishedAt: 1 }, true)).toEqual({ activityLog });
  });
});

test("an opened log keeps the answer that came as a chat message", () => {
  const ask = { type: "question", label: "Asked", status: "complete", questions: [{ question: "Which?", options: [] }] };
  const run = { type: "bash", label: "Ran", status: "complete" };
  const opened = logWithRowAnswers(
    JSON.stringify([run, ask, run, ask]),
    JSON.stringify([ask, { ...ask, answers: { "Which?": "The second" } }]),
  );
  expect(JSON.parse(opened)).toEqual([run, ask, run, { ...ask, answers: { "Which?": "The second" } }]);
});

async function chatWithMessages(count: number) {
  const t = convexTest({ schema, modules, transactionLimits: true });
  const subject = "clerk|folded-transcript";
  const parentId = await t.run(async ({ db }) => {
    const userId = await db.insert("users", { clerkId: subject });
    const repoId = await db.insert("githubRepos", { owner: "eva", name: "chat", installationId: 1, connectedBy: userId });
    const sessionId = await db.insert("sessions", { userId, repoId, title: "Chat", status: "closed" });
    return db.insert("sessionChats", { sessionId, userId, repoId });
  });
  const add = (from: number, count: number) =>
    t.run(async ({ db }) => {
      for (let n = from; n < from + count; n++) {
        await db.insert("messages", { parentId, role: "user", content: `m${n}`, timestamp: n });
      }
    });
  await add(0, count);
  return { t, parentId, add, user: t.withIdentity({ subject }) };
}

test("transcript reads skip the session plan and task event bodies", async () => {
  const { t, parentId, user } = await chatWithMessages(2);
  await t.run(async ({ db }) => {
    const chat = await db.get(parentId);
    if (!chat) throw new Error("Missing chat");
    await db.patch(chat.sessionId, { planContent: "p".repeat(16_000) });
    await db.insert("messages", {
      parentId, role: "user", content: "", timestamp: 5,
      taskEvent: { field: "description", newValue: "x".repeat(16_000) },
    });
  });
  for (const range of [{ tail: 10 }, { since: 0 }]) {
    await user.run(async ctx => {
      const rows = await ctx.runQuery(api.messages.listByParent, { parentId, ...range });
      expect(rows.map(row => row.content)).toEqual(["m0", "m1"]);
      expect((await ctx.meta.getTransactionMetrics()).bytesRead.used).toBeLessThan(2_000);
    });
  }
});

test("jump history reads only prompts strictly before the live transcript", async () => {
  const { t, parentId, add, user } = await chatWithMessages(4);
  const before = await t.run(async ({ db }) => {
    const boundary = await db.insert("messages", {
      parentId, role: "user", content: "x".repeat(80_000), timestamp: 5,
    });
    const row = await db.get(boundary);
    if (!row) throw new Error("Missing transcript boundary");
    return row._creationTime;
  });
  await add(6, 30);
  await user.run(async ctx => {
    const rows = await ctx.runQuery(api.messages.listUserMessagesByParent, { parentId, before });
    expect(rows.map(row => row.content)).toEqual(["m0", "m1", "m2", "m3"]);
    expect((await ctx.meta.getTransactionMetrics()).bytesRead.used).toBeLessThan(3_000);
  });
});

test("an open chat keeps its first rows and gains every later one", async () => {
  const { t, parentId, add, user } = await chatWithMessages(25);
  const newest = await t.run(({ db }) => db.query("messages").order("desc").first());
  const args = { ...transcriptOpenArgs(parentId, 0), openedAt: (newest?._creationTime ?? 0) + 0.0005 };
  const contents = async () => (await user.query(api.messages.listByParent, args)).map((row) => row.content);
  expect(await contents()).toEqual(Array.from({ length: 10 }, (_, n) => `m${n + 15}`));
  await add(25, 14);
  expect(await contents()).toEqual(Array.from({ length: 24 }, (_, n) => `m${n + 15}`));
});

test("a device clock an hour fast loses no row that was on screen", async () => {
  const { parentId, add, user } = await chatWithMessages(25);
  type Row = FunctionReturnType<typeof api.messages.listByParent>[number];
  let feed: TranscriptFeed<Id<"sessionChats">, Row> = {
    args: transcriptOpenArgs(parentId, Date.now() + 3_600_000),
    rows: undefined,
  };
  const receive = async () => {
    const { history, live } = transcriptRanges(feed.args);
    const parts = await Promise.all([history, live].map(args => user.query(api.messages.listByParent, args)));
    feed = nextTranscriptFeed(feed, parts.flat());
    return (feed.rows ?? []).map((row) => row.content);
  };
  const messages = (from: number, to: number) => Array.from({ length: to - from }, (_, n) => `m${n + from}`);
  expect(await receive()).toEqual(messages(15, 25));
  await add(25, 3);
  expect(await receive()).toEqual(messages(15, 25));
  expect(await receive()).toEqual(messages(5, 28));
  const { args } = feed;
  await add(28, 12);
  expect(await receive()).toEqual(messages(5, 40));
  expect(feed.args).toBe(args);
});

test("a large finished log stays out of the transcript and expands losslessly", async () => {
  const { t, parentId, user } = await chatWithMessages(0);
  const log = JSON.stringify([{ type: "bash", label: "Ran", output: { text: "Context compacted" + "x".repeat(100_000) } }]);
  const messageId = await t.run(async ctx => {
    const id = await ctx.db.insert("messages", { parentId, role: "assistant", timestamp: 1, content: "" });
    await writeAssistantTurnResult(ctx, parentId, { content: "Done", activityLog: log });
    return id;
  });
  const saved = await t.run(({ db }) => db.get(messageId));
  if (!saved?.foldedActivity) throw new Error("Log was left on the message");
  expect(lostActivityContext(saved)).toBe(true);
  expect(JSON.stringify(saved).length).toBeLessThan(1000);
  await t.run(async ({ db }) => {
    const chat = await db.get(parentId);
    if (!chat) throw new Error("Missing chat");
    await db.insert("inboxScopes", {
      userId: chat.userId, clerkId: "clerk|folded-transcript", repoIds: [chat.repoId], emails: [],
    });
  });
  const [row] = await user.query(api.messages.listByParent, { parentId });
  expect(row.stepsFolded).toBe(true);
  expect(row.activityLog).toBe("[]");
  expect(await user.query(api.messages.activityLogById, { messageId })).toBe(log);
  await t.run(async ({ db }) => {
    const person = await db.query("users").first();
    if (!person) throw new Error("No user");
    await db.patch(person._id, { experimentalFlags: { claudeStyleActivity: true } });
  });
  const [expanded] = await user.query(api.messages.listByParent, { parentId });
  expect(expanded.activityLog).toBe(transcriptLogFields({ activityLog: log, finishedAt: 1 }, true).activityLog);
  expect(expanded.stepsFolded).toBeUndefined();
  await user.mutation(api.auth.setExperimentalFlag, { key: "claudeStyleActivity", enabled: false });
  const [collapsed] = await user.query(api.messages.listByParent, { parentId });
  expect(collapsed.stepsFolded).toBe(true);
  await t.mutation(internal.messages.updateLastInternal, { parentId, messageId, activityLog: "[]" });
  expect(await user.query(api.messages.activityLogById, { messageId })).toBe("[]");
  expect(await t.run(({ db }) => db.query("messageActivityLogs").first())).toBeNull();
  await t.mutation(internal.messages.updateLastInternal, { parentId, messageId, activityLog: log });
  await t.run(ctx => deleteChatRows(ctx, parentId));
  expect(await t.run(({ db }) => db.query("messageActivityLogs").first())).toBeNull();
});

test("folding recent history preserves transcript rows and never splits a log twice", async () => {
  const { t, user, parentId } = await chatWithMessages(0);
  const log = JSON.stringify([{ type: "bash", output: { text: "x".repeat(8000) } }]);
  const id = await t.run(async ({ db }) => {
    const fields = { parentId, role: "assistant" as const, content: "Done", timestamp: 1, activityLog: log };
    await db.insert("messages", fields);
    return db.insert("messages", { ...fields, finishedAt: 2 });
  });
  const before = await user.query(api.messages.listByParent, { parentId });
  expect(await t.mutation(internal.migrations.foldRecentActivity, {})).toEqual({ scanned: 2, folded: 1 });
  expect(await t.mutation(internal.migrations.foldRecentActivity, {})).toEqual({ scanned: 2, folded: 0 });
  expect(await user.query(api.messages.listByParent, { parentId })).toEqual(before);
  expect(await user.query(api.messages.activityLogById, { messageId: id })).toBe(log);
});
