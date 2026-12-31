import { lastTaskRunOutcome } from "../convex/_agentTasks/taskRunStatus";
import { convexTest } from "convex-test";
import workflow from "@convex-dev/workflow/test";
import { afterEach, beforeEach, describe, expect, test, vi } from "bun:test";
import { api, internal } from "../convex/_generated/api";
import schema from "../convex/schema";
import type { Doc } from "../convex/_generated/dataModel";
import { closeTurn, openSessionChatTurn } from "../convex/_chat/turnStore";
import { insertWorkSession } from "../convex/_sessions/work";
import { findMainChat } from "../convex/_sessionChats/helpers";
import { taskScheduledAt } from "../convex/_agentTasks/runState";
import { modules } from "./_helpers/convexModules";

const TIMEOUT_MS = 30_000;
const CLERK_ID = "clerk|quick-task-run";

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
      defaultModel: "claude:opus",
    });
    const repo = await ctx.db.get(repoId);
    if (!repo) throw new Error("repo not stored");
    const session = await insertWorkSession(ctx, {
      repo,
      createdBy: userId,
      title: "Clean up the flag",
      description: "Remove the never events flag.",
      workStatus: "todo",
    });
    return { userId, repoId, taskId: session._id };
  });
  const asUser = t.withIdentity({ subject: CLERK_ID });
  const status = () =>
    t.run(async (ctx) => (await ctx.db.get(ids.taskId))?.workStatus);
  const facts = () =>
    asUser.query(api.sessions.getRunFacts, { sessionId: ids.taskId });

  async function endTurn(
    taskRun: Doc<"turns">["taskRun"],
    state: "done" | "error" | "cancelled",
  ) {
    const sessionId = ids.taskId;
    await t.run(async (ctx) => {
      const chat = await findMainChat(ctx.db, sessionId);
      if (!chat) throw new Error("main chat missing");
      const chatId = chat._id;
      const turnId = await openSessionChatTurn(ctx, {
        chatId,
        sessionId,
        streamingEntityId: String(chatId),
        model: "claude:opus",
        repoId: ids.repoId,
        taskRun,
      });
      const turn = await ctx.db.get(turnId);
      if (turn) await closeTurn(ctx, turn, state);
    });
  }

  const setStatus = (value: NonNullable<Doc<"sessions">["workStatus"]>) =>
    t.run((ctx) => ctx.db.patch(ids.taskId, { workStatus: value }));

  return { t, ids, asUser, status, facts, endTurn, setStatus };
}

describe("a quick task's Run is a turn in its chat", () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  test(
    "Run asks its chat for a task-mode turn",
    async () => {
      const { t, ids, asUser, status, facts } = await fixture();
      await asUser.mutation(api.sessions.startExecution, { id: ids.taskId });

      expect(await status()).toBe("in_progress");
      expect(await facts()).toMatchObject({ hasRuns: true, hasActiveRun: true });
      const queued = await t.run((ctx) =>
        ctx.db.query("queuedMessages").collect(),
      );
      expect(queued.map((row) => [row.displayContent, row.taskRun])).toEqual([
        [
          "Clean up the flag\n\nRemove the never events flag.",
          { mode: "implementation" },
        ],
      ]);
      expect(queued[0]?.content).toContain("Implement this task by editing the source files directly.");
      expect(queued[0]?.taskSessionId).toBe(ids.taskId);

      await expect(
        asUser.mutation(api.sessions.startExecution, { id: ids.taskId }),
      ).rejects.toThrow("already has an active execution");
    },
    TIMEOUT_MS,
  );

  test(
    "a pre-index queued run remains active before and after backfill",
    async () => {
      const { t, ids, asUser, facts } = await fixture();
      await asUser.mutation(api.sessions.startExecution, { id: ids.taskId });
      const id = await t.run(async ({ db }) => {
        const row = await db.query("queuedMessages").unique();
        if (!row) throw new Error("Missing task run");
        await db.patch(row._id, { taskSessionId: undefined });
        return row._id;
      });
      expect((await facts())?.hasActiveRun).toBe(true);
      expect(await t.mutation(internal.migrations.indexQueuedTaskRuns, {})).toBe(1);
      expect(await t.mutation(internal.migrations.indexQueuedTaskRuns, {})).toBe(0);
      expect((await t.run(({ db }) => db.get(id)))?.taskSessionId).toBe(ids.taskId);
      expect((await facts())?.hasActiveRun).toBe(true);
      await t.run(({ db }) => db.delete(id));
      expect((await facts())?.hasActiveRun).toBe(false);
    },
    TIMEOUT_MS,
  );

  test(
    "the first chat message starts a To Do session with its saved prompt",
    async () => {
      const { t, ids, asUser, status, facts, setStatus } = await fixture();
      const [savedFile, sentFile] = await t.run(async (ctx) => [
        await ctx.storage.store(new Blob(["saved"])),
        await ctx.storage.store(new Blob(["sent"])),
      ]);
      await asUser.mutation(api.sessions.addAttachments, {
        sessionId: ids.taskId,
        storageIds: [savedFile],
      });
      await asUser.mutation(api.sessions.scheduleExecution, {
        id: ids.taskId,
        scheduledAt: Date.now() + 60_000,
      });
      const send = (message: string, attachmentStorageIds?: typeof savedFile[]) =>
        asUser.mutation(api.chats.send, {
          target: String(ids.taskId),
          message,
          attachmentStorageIds,
          timeZone: "Europe/London",
        });

      await send("Keep the docs.", [sentFile]);

      expect(await status()).toBe("in_progress");
      expect(await facts()).toMatchObject({ hasRuns: true, hasActiveRun: true });
      const session = await t.run((ctx) => ctx.db.get(ids.taskId));
      expect(session && taskScheduledAt(session)).toBeUndefined();
      const [first] = await t.run((ctx) =>
        ctx.db.query("queuedMessages").collect(),
      );
      expect(first).toMatchObject({
        displayContent:
          "Clean up the flag\n\nRemove the never events flag.\n\nKeep the docs.",
        taskRun: { mode: "implementation" },
        attachmentStorageIds: [savedFile, sentFile],
      });
      expect(first?.content).toContain("Keep the docs.");

      await setStatus("todo");
      await send("One more thing.");
      const rows = await t.run((ctx) =>
        ctx.db.query("queuedMessages").collect(),
      );
      expect(rows.at(-1)).toMatchObject({ content: "One more thing." });
      expect(rows.at(-1)?.taskRun).toBeUndefined();
    },
    TIMEOUT_MS,
  );

  test(
    "a Run turn's end leaves the card In progress, and a failed Run is marked",
    async () => {
      const { ids, asUser, status, endTurn, setStatus } = await fixture();
      const run: Doc<"turns">["taskRun"] = { mode: "implementation" };

      await setStatus("in_progress");
      await endTurn(run, "done");
      expect(await status()).toBe("in_progress");

      await setStatus("in_progress");
      await endTurn(run, "cancelled");
      expect(await status()).toBe("in_progress");

      await setStatus("in_progress");
      await endTurn(run, "error");
      expect(await status()).toBe("in_progress");
      expect(
        await asUser.query(api.sessions.listFailedRunIds, {
          repoId: ids.repoId,
          sessionIds: [ids.taskId],
        }),
      ).toEqual([ids.taskId]);
    },
    TIMEOUT_MS,
  );

  test(
    "a status picked during the Run stays, and a plain chat turn never moves the card",
    async () => {
      const { status, endTurn, setStatus } = await fixture();

      await setStatus("done");
      await endTurn({ mode: "implementation" }, "error");
      expect(await status()).toBe("done");

      await setStatus("in_progress");
      await endTurn(undefined, "done");
      expect(await status()).toBe("in_progress");
    },
    TIMEOUT_MS,
  );

  test(
    "a later chat reply clears the failed Run from the card",
    async () => {
      const { t, ids, asUser, endTurn, setStatus } = await fixture();
      const failed = async () => (await asUser.query(api.needsYou.list, { repoId: ids.repoId }))
        .filter(row => row.group === "failed").map(row => row.sessionId);
      await setStatus("in_progress");
      await endTurn({ mode: "implementation" }, "error");
      expect(await failed()).toEqual([ids.taskId]);
      await t.run(ctx => ctx.db.patch(ids.taskId, { lastReplyFailedRun: undefined }));
      expect(await failed()).toEqual([ids.taskId]);
      expect(await t.mutation(internal.migrations.backfillTaskFailures, {})).toBe(1);
      expect(await t.mutation(internal.migrations.backfillTaskFailures, {})).toBe(0);
      expect(await failed()).toEqual([ids.taskId]);
      await endTurn(undefined, "done");
      expect(await failed()).toEqual([]);
      expect(
        await asUser.query(api.sessions.listFailedRunIds, {
          repoId: ids.repoId,
          sessionIds: [ids.taskId],
        }),
      ).toEqual([]);
    },
    TIMEOUT_MS,
  );
});

test("finding the last run stays under 2 KiB after 1,000 large chat replies", async () => {
  const t = convexTest({ schema, modules, transactionLimits: { bytesRead: 2048 } });
  const sessionId = await t.run(async ({ db }) => {
    const userId = await db.insert("users", {});
    const repoId = await db.insert("githubRepos", { owner: "test", name: "repo", installationId: 1 });
    const id = await db.insert("sessions", { repoId, userId, title: "History", status: "closed" });
    const row = {
      sessionId: id, entityId: id, repoId, streamingEntityId: String(id),
      model: "claude:opus", open: false, state: "done",
      leaseGeneration: 0, leaseExpiresAt: 0, turnStartedAt: 1,
    } as const;
    await db.insert("turns", { ...row, taskRun: { mode: "implementation" } });
    const prompt = "x".repeat(2048);
    for (let i = 0; i < 1000; i++) {
      await db.insert("turns", { ...row, turnStartedAt: i + 2, prompt });
    }
    return id;
  });
  await expect(t.run(({ db }) => db.query("turns")
    .withIndex("by_session_open", q => q.eq("sessionId", sessionId).eq("open", false))
    .order("desc").first())).rejects.toThrow();
  const outcome = await t.run(({ db }) => lastTaskRunOutcome(db, { _id: sessionId }));
  expect(outcome?.startedAt).toBe(1);
}, TIMEOUT_MS);
