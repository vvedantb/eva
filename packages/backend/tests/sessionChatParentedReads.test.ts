import { convexTest } from "convex-test";
import { describe, expect, test, vi } from "bun:test";
import { api, internal } from "../convex/_generated/api";
import schema from "../convex/schema";
import { modules } from "./_helpers/convexModules";
import { insertStandaloneSession } from "./_helpers/sessions";

const TIMEOUT_MS = 30_000;
const CLERK_ID = "clerk|session-chat-reads";

async function fixture() {
  const t = convexTest(schema, modules);
  const ids = await t.run(async (ctx) => {
    const userId = await ctx.db.insert("users", {
      clerkId: CLERK_ID,
    });
    const repoId = await ctx.db.insert("githubRepos", {
      owner: "vvedantb",
      name: "eva",
      installationId: 1,
      connectedBy: userId,
    });
    const sessionId = await insertStandaloneSession(ctx.db, {
      repoId,
      userId,
      title: "Seed invoices",
      status: "active",
      numId: 1,
      sandboxId: "sbx_1",
      branchName: "eva/session-1",
    });
    const mainChatId = await ctx.db.insert("sessionChats", {
      sessionId,
      repoId,
      userId,
    });
    const sideChatId = await ctx.db.insert("sessionChats", {
      sessionId,
      repoId,
      userId,
    });
    await ctx.db.insert("messages", {
      parentId: mainChatId,
      role: "user",
      userId,
      content: "Seed the invoices table",
      timestamp: 1_000,
    });
    await ctx.db.insert("messages", {
      parentId: mainChatId,
      role: "assistant",
      content: "Seeded 12 invoices.",
      timestamp: 2_000,
      beforeSha: "aaa",
      afterSha: "bbb",
    });
    await ctx.db.insert("messages", {
      parentId: sideChatId,
      role: "user",
      content: "Add a test",
      timestamp: 3_000,
    });
    await ctx.db.insert("messages", {
      parentId: sideChatId,
      role: "assistant",
      content: "Added a test.",
      timestamp: 4_000,
      beforeSha: "bbb",
      afterSha: "ccc",
    });
    return { userId, repoId, sessionId, mainChatId, sideChatId };
  });
  return { t, asUser: t.withIdentity({ subject: CLERK_ID }), ...ids };
}

describe("session reads go through its chats", () => {
  test("reopening a legacy chat moves hidden details once and preserves unread state", async () => {
    vi.useFakeTimers({ toFake: ["setTimeout"] });
    try {
      const { t, asUser, mainChatId: parentId } = await fixture();
      const activityLog = JSON.stringify([{ type: "bash", output: { text: "output".repeat(1000) } }]);
      const messageId = await t.run(({ db }) => db.insert("messages", {
        parentId, role: "assistant", content: "Done", timestamp: 5000, finishedAt: 5100, activityLog,
      }));
      const open = () => asUser.mutation(api.chatReads.markRead, { parentId, opened: true });
      await open();
      await t.finishAllScheduledFunctions(vi.runAllTimers);
      expect((await t.run(({ db }) => db.get(parentId)))?.activityHistoryChecked).toBe(true);
      expect((await t.run(({ db }) => db.get(messageId)))?.foldedActivity).toBeDefined();
      await open();
      await t.finishAllScheduledFunctions(vi.runAllTimers);
      expect((await t.run(({ db }) => db.query("messageActivityLogs").collect()))).toHaveLength(1);
      expect((await asUser.query(api.chatReads.isUnread, { parentId })).hasUnread).toBe(false);
      expect(await asUser.query(api.messages.activityLogById, { messageId })).toBe(activityLog);
    } finally {
      vi.useRealTimers();
    }
  }, TIMEOUT_MS);

  test("a project recap picks the most recent live tasks, breaking ties by task number", async () => {
    const { t, userId, repoId, sessionId, mainChatId } = await fixture();
    const { recapId, ids } = await t.run(async ({ db }) => {
      const projectId = await db.insert("projects", { repoId, userId, title: "Project", rawInput: "" });
      await db.patch(sessionId, { coordinatorOf: projectId, workStatus: undefined });
      const ids = [];
      for (let numId = 1; numId <= 23; numId++) {
        const childId = await db.insert("sessions", {
          repoId, userId, projectId, title: "Task", numId, status: "closed", workStatus: "done",
          lastTurnFinishedAt: numId <= 3 ? 100 : 200,
          deletedAt: numId === 23 ? 300 : undefined,
        });
        await db.insert("sessionChats", { sessionId: childId, userId, repoId });
        ids.push(childId);
      }
      const recapId = await db.insert("chatRecaps", {
        parentId: mainChatId, userId, kind: "full", since: 0, createdAt: 400,
      });
      return { recapId, ids };
    });
    const context = () => t.query(internal.chatRecaps.recapContext, { recapId });
    expect((await context())?.allowedIds).toEqual([...ids.slice(3, 22), ids[0]]);
    await t.run(({ db }) => db.patch(recapId, { kind: "away", since: 100 }));
    expect((await context())?.allowedIds).toEqual(ids.slice(3, 22));
  }, TIMEOUT_MS);

  test("folding an old reply preserves its transcript, expanded log and access checks", async () => {
    const f = await fixture();
    const parentId = f.mainChatId;
    const activityLog = JSON.stringify([{ type: "bash", output: { text: "result".repeat(2000) } }]);
    const messageId = await f.t.run(async ({ db }) => {
      await db.insert("inboxScopes", { clerkId: CLERK_ID, userId: f.userId, repoIds: [f.repoId], emails: [] });
      return db.insert("messages", {
        parentId, role: "assistant", content: "Ran tests", timestamp: 5000, finishedAt: 6000, activityLog,
      });
    });
    const list = () => f.asUser.query(api.messages.listByParent, { parentId });
    const before = await list();
    const fold = () => f.t.mutation(internal.migrations.foldRecentActivity, { parentId });
    expect((await fold()).folded).toBe(1);
    expect((await fold()).folded).toBe(0);
    expect(await list()).toEqual(before);
    expect(await f.asUser.query(api.messages.activityLogById, { messageId })).toBe(activityLog);
    await f.t.run(async ({ db }) => {
      const userId = await db.insert("users", { clerkId: "outsider" });
      await db.insert("inboxScopes", { clerkId: "outsider", userId, repoIds: [], emails: [] });
    });
    const outsider = f.t.withIdentity({ subject: "outsider" });
    await expect(outsider.query(api.messages.listByParent, { parentId })).rejects.toThrow("Not authorized");
    await expect(outsider.query(api.messages.activityLogById, { messageId })).rejects.toThrow("Not authorized");
  }, TIMEOUT_MS);

  test(
    "title regeneration reads the Main chat",
    async () => {
      const f = await fixture();
      const context = await f.t.query(internal.sessions.getTitleContext, {
        sessionId: f.sessionId,
      });
      expect(context?.messages.map((message) => message.content)).toEqual([
        "Seed the invoices table",
        "Seeded 12 invoices.",
      ]);
    },
    TIMEOUT_MS,
  );

  test(
    "sidebar preview reads the Main chat's first user message",
    async () => {
      const f = await fixture();
      expect(
        await f.asUser.query(api.sessions.getFirstMessagePreview, {
          id: f.sessionId,
        }),
      ).toBe("Seed the invoices table");
    },
    TIMEOUT_MS,
  );

  test(
    "the seeded-restore alert lands in the Main chat",
    async () => {
      const f = await fixture();
      await f.t.mutation(internal._chat.seededRestoreAlert.insert, {
        parentId: f.sessionId,
        error: "pg_restore failed",
      });
      const alerts = await f.t.run(async (ctx) =>
        (
          await ctx.db
            .query("messages")
            .withIndex("by_parent", (q) => q.eq("parentId", f.mainChatId))
            .collect()
        ).filter((message) => message.isSystemAlert === true),
      );
      expect(alerts).toHaveLength(1);
      expect(alerts[0]?.errorDetail).toBe("pg_restore failed");
    },
    TIMEOUT_MS,
  );
});
