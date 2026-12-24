import { convexTest } from "convex-test";
import { describe, expect, test } from "bun:test";
import { api } from "../convex/_generated/api";
import schema from "../convex/schema";
import { inboxChatRefFromHref, mergeInboxRows } from "@eva/shared/inbox";
import { modules } from "./_helpers/convexModules";

const CLERK_ID = "clerk|inbox";
const OTHER_CLERK_ID = "clerk|inbox-other";
const TIMEOUT_MS = 30_000;

describe("mergeInboxRows", () => {
  test("one row for each chat, in its most urgent group, chats before alerts", () => {
    const merged = mergeInboxRows([
      { key: "task-a", group: "new" as const, kind: "chat" as const, at: 9 },
      { key: "task-a", group: "needs_you" as const, kind: "chat" as const, at: 1 },
      { key: "task-b", group: "new" as const, kind: "alert" as const, at: 8 },
      { key: "task-b", group: "new" as const, kind: "chat" as const, at: 2 },
      { key: "task-c", group: "needs_you" as const, kind: "chat" as const, at: 5 },
      { key: "note-d", group: "new" as const, kind: "alert" as const, at: 7 },
    ]);
    expect(merged.map((row) => [row.key, row.group, row.kind])).toEqual([
      ["task-c", "needs_you", "chat"],
      ["task-a", "needs_you", "chat"],
      ["note-d", "new", "alert"],
      ["task-b", "new", "chat"],
    ]);
  });
});

describe("notifications fold into their chat's row", () => {
  test("a link names its chat, and the chat row takes the newer notification's line", () => {
    const base = "/vvedantb/eva/web";
    expect(inboxChatRefFromHref(`${base}/quick-tasks/450`)).toEqual({ kind: "task", numId: 450 });
    expect(inboxChatRefFromHref(`${base}/projects/7/902/activity`)).toEqual({ kind: "task", numId: 902 });
    expect(inboxChatRefFromHref(`${base}/projects/7?tasks=906&task=906`)).toEqual({ kind: "task", numId: 906 });
    expect(inboxChatRefFromHref(`${base}/projects/7/sandbox/replies?thread=x`)).toEqual({ kind: "project", numId: 7 });
    expect(inboxChatRefFromHref("/vvedantb/eva/sessions/412")).toEqual({ kind: "session", numId: 412 });
    expect(inboxChatRefFromHref(`${base}/docs/3`)).toBeUndefined();

    const [row] = mergeInboxRows([
      { key: "task-450", group: "new" as const, kind: "chat" as const, at: 1, preview: "Ran the tests" },
      { key: "task-450", group: "new" as const, kind: "alert" as const, at: 5, preview: "PR merged · moved to done" },
    ]);
    expect(row).toMatchObject({ kind: "chat", at: 5, preview: "PR merged · moved to done" });
  });
});

describe("inbox.list", () => {
  test(
    "lists chats the caller took part in, and Done hides one until newer activity",
    async () => {
      const t = convexTest(schema, modules);
      const ids = await t.run(async (ctx) => {
        const userId = await ctx.db.insert("users", { clerkId: CLERK_ID });
        const otherUserId = await ctx.db.insert("users", { clerkId: OTHER_CLERK_ID });
        const repoId = await ctx.db.insert("githubRepos", {
          owner: "vvedantb",
          name: "eva",
          installationId: 1,
          connectedBy: userId,
        });
        const projectId = await ctx.db.insert("projects", {
          repoId,
          userId: otherUserId,
          members: [userId],
          title: "Checkout",
          rawInput: "Checkout",
          numId: 1,
          lastTurnFinishedAt: 50,
        });
        const sessionId = await ctx.db.insert("sessions", {
          repoId,
          userId,
          title: "Fix login test",
          status: "closed",
          workStatus: "todo",
          numId: 2,
          createdBy: userId,
          createdAt: 0,
          updatedAt: 0,
          lastTurnFinishedAt: 50,
        });
        const read = { userId, repoId, lastReadAt: 10 };
        await ctx.db.insert("chatReads", { ...read, parentId: projectId });
        await ctx.db.insert("chatReads", { ...read, parentId: sessionId });
        return { userId, sessionId, projectId };
      });
      const asUser = t.withIdentity({ subject: CLERK_ID });
      const listed = async () =>
        (await asUser.query(api.inbox.list, {})).map((row) => [row.title, row.group]);

      expect(await listed()).toEqual([["Fix login test", "new"]]);

      await t.run(async (ctx) => {
        const row = await ctx.db
          .query("chatReads")
          .withIndex("by_user_parent", (q) =>
            q.eq("userId", ids.userId).eq("parentId", ids.projectId),
          )
          .unique();
        if (row) await ctx.db.patch(row._id, { joinedAt: 20 });
      });
      expect((await listed()).map(([title]) => title).sort()).toEqual([
        "Checkout",
        "Fix login test",
      ]);

      const { previousDoneAt } = await asUser.mutation(api.inbox.markDone, {
        chatId: ids.sessionId,
      });
      expect((await listed()).map(([title]) => title)).toEqual(["Checkout"]);
      await asUser.mutation(api.inbox.undoDone, {
        chatId: ids.sessionId,
        previousDoneAt,
        readNotificationIds: [],
      });
      expect((await listed()).map(([title]) => title)).toContain("Fix login test");
      await asUser.mutation(api.inbox.markDone, { chatId: ids.sessionId });
      await t.run((ctx) =>
        ctx.db.patch(ids.sessionId, { lastTurnFinishedAt: Date.now() + 1_000 }),
      );
      expect((await listed()).map(([title]) => title)).toContain("Fix login test");

      const notificationId = await t.run((ctx) =>
        ctx.db.insert("notifications", {
          userId: ids.userId,
          type: "task_complete",
          title: "Quick task completed: Fix login test",
          read: false,
          createdAt: Date.now(),
          chatTarget: String(ids.sessionId),
        }),
      );
      const isRead = () => t.run(async (ctx) => (await ctx.db.get(notificationId))?.read);
      const undo = await asUser.mutation(api.inbox.markDone, {
        chatId: ids.sessionId,
        notificationId,
      });
      expect(await isRead()).toBe(true);
      await asUser.mutation(api.inbox.undoDone, { chatId: ids.sessionId, ...undo });
      expect(await isRead()).toBe(false);
    },
    TIMEOUT_MS,
  );
});
