import { convexTest } from "convex-test";
import { describe, expect, test } from "bun:test";
import { api } from "../convex/_generated/api";
import schema from "../convex/schema";
import { insertWorkSession } from "../convex/_sessions/work";
import { readBoard } from "./_helpers/board";
import { modules } from "./_helpers/convexModules";


const TIMEOUT_MS = 30_000;
const CLERK_ID = "clerk|quick-task-restore";
const OUTSIDER_CLERK_ID = "clerk|quick-task-restore-outsider";

async function fixture() {
  const t = convexTest(schema, modules);
  const { repoId, taskId } = await t.run(async (ctx) => {
    const userId = await ctx.db.insert("users", { clerkId: CLERK_ID });
    await ctx.db.insert("users", { clerkId: OUTSIDER_CLERK_ID });
    const repoId = await ctx.db.insert("githubRepos", {
      owner: "vvedantb",
      name: "quick-task-restore-test",
      installationId: 1,
      connectedBy: userId,
    });
    const repo = await ctx.db.get(repoId);
    if (!repo) throw new Error("repo not stored");
    const session = await insertWorkSession(ctx, {
      repo,
      createdBy: userId,
      title: "Archived by mistake",
      workStatus: "todo",
    });
    return { repoId, taskId: session._id };
  });
  return { t, asUser: t.withIdentity({ subject: CLERK_ID }), repoId, taskId };
}

describe("unarchiving a quick task", () => {
  test(
    "puts the task back in the list it vanished from",
    async () => {
      const f = await fixture();
      await f.asUser.mutation(api.sessions.deleteWork, { id: f.taskId });
      const afterArchive = await readBoard(f.asUser, f.repoId);
      expect(afterArchive.map((task) => task._id)).toEqual([]);
      const archived = await f.asUser.query(api.sessions.listDeletedWork, {
        repoId: f.repoId,
      });
      expect(archived.map((task) => task._id)).toEqual([f.taskId]);

      await f.asUser.mutation(api.sessions.restoreWork, { id: f.taskId });

      const afterRestore = await readBoard(f.asUser, f.repoId);
      expect(afterRestore.map((task) => task._id)).toEqual([f.taskId]);
      const row = await f.t.run((ctx) => ctx.db.get(f.taskId));
      expect(row?.deletedAt).toBeUndefined();
      expect(row?.workStatus).toBe("todo");
    },
    TIMEOUT_MS,
  );

  test(
    "is a no-op on a task that was never archived",
    async () => {
      const f = await fixture();
      await f.asUser.mutation(api.sessions.restoreWork, { id: f.taskId });
      const tasks = await readBoard(f.asUser, f.repoId);
      expect(tasks.map((task) => task._id)).toEqual([f.taskId]);
    },
    TIMEOUT_MS,
  );

  test(
    "refuses a task the caller has no access to",
    async () => {
      const f = await fixture();
      await f.asUser.mutation(api.sessions.deleteWork, { id: f.taskId });
      await expect(
        f.t
          .withIdentity({ subject: OUTSIDER_CLERK_ID })
          .mutation(api.sessions.restoreWork, { id: f.taskId }),
      ).rejects.toThrow(/Not authorized|not found/);
    },
    TIMEOUT_MS,
  );
});

describe("the link of a deleted chat", () => {
  test(
    "opens it read-only on web and phone, and Restore makes it a normal chat again",
    async () => {
      const f = await fixture();
      const numId = await f.t.run(async (ctx) => {
        await ctx.db.patch(f.taskId, { sandboxId: "box", status: "closed", workStatus: "in_progress" });
        return (await ctx.db.get(f.taskId))?.numId;
      });
      if (numId === undefined) throw new Error("no number");
      const { chatId } = await f.asUser.mutation(api.sessions.ensureOwned, {
        owner: { kind: "work", sessionId: f.taskId },
      });
      const link = { repoId: f.repoId, numId };
      const rootId = await f.t.run((ctx) =>
        ctx.db.insert("messages", { parentId: chatId, role: "user", content: "Start here", timestamp: 1 }),
      );
      await f.asUser.mutation(api.threads.reply, { rootId, content: "First reply" });
      expect((await f.asUser.query(api.threads.posts, { rootId }))?.canReply).toBe(true);
      const before = Date.now();
      await f.asUser.mutation(api.sessions.deleteWork, { id: f.taskId });

      const deleted = await f.asUser.query(api.sessions.getByNumId, link);
      expect(deleted?.deletedAt).toBeDefined();
      expect(deleted?.archive?.sandboxDeleteAfter).toBeGreaterThanOrEqual(before + 48 * 60 * 60 * 1000);
      expect((await f.asUser.query(api.sessions.get, { id: f.taskId }))?.deletedAt).toBeDefined();
      expect(await f.asUser.query(api.chats.get, { target: chatId })).toMatchObject({
        archived: "task",
        canReply: false,
      });
      await expect(f.asUser.mutation(api.chats.send, { timeZone: "UTC", target: chatId, message: "Go on" })).rejects.toThrow("closed");
      await expect(f.asUser.mutation(api.sessions.startSandbox, { sessionId: f.taskId })).rejects.toThrow(
        "This task is deleted and read-only",
      );
      await expect(f.asUser.mutation(api.threads.reply, { rootId, content: "@Eva go on" })).rejects.toThrow(
        "This task is deleted and read-only",
      );
      const thread = await f.asUser.query(api.threads.posts, { rootId });
      expect(thread?.canReply).toBe(false);
      expect(thread?.posts.map((post) => post.text)).toEqual(["First reply"]);
      const outsider = f.t.withIdentity({ subject: OUTSIDER_CLERK_ID });
      expect(await outsider.query(api.sessions.getByNumId, link)).toBeNull();
      expect(await outsider.query(api.sessions.get, { id: f.taskId })).toBeNull();

      await f.asUser.mutation(api.sessions.restoreWork, { id: f.taskId });
      const restored = await f.asUser.query(api.sessions.getByNumId, link);
      expect(restored).toMatchObject({ sandboxId: "box" });
      expect(restored?.deletedAt).toBeUndefined();
      expect(restored?.archive).toBeUndefined();
      expect((await f.asUser.query(api.chats.get, { target: chatId }))?.canReply).toBe(true);
    },
    TIMEOUT_MS,
  );

  test(
    "offers no Restore on the phone when its project is deleted too",
    async () => {
      const f = await fixture();
      const { chatId } = await f.asUser.mutation(api.sessions.ensureOwned, {
        owner: { kind: "work", sessionId: f.taskId },
      });
      await f.t.run(async (ctx) => {
        const user = await ctx.db.query("users").first();
        if (!user) throw new Error("no user");
        const projectId = await ctx.db.insert("projects", {
          repoId: f.repoId,
          userId: user._id,
          title: "Billing",
          rawInput: "Billing",
          numId: 7,
          archivedAt: 1,
        });
        await ctx.db.patch(f.taskId, { projectId, deletedAt: 1 });
      });
      expect(await f.asUser.query(api.chats.get, { target: chatId })).toMatchObject({
        archived: "project",
        canReply: false,
      });
    },
    TIMEOUT_MS,
  );
});

describe("an archived task", () => {
  test(
    "refuses edits and comments until it is unarchived",
    async () => {
      const f = await fixture();
      await f.asUser.mutation(api.sessions.deleteWork, { id: f.taskId });
      await expect(
        f.asUser.mutation(api.sessions.updateStatus, {
          id: f.taskId,
          status: "done",
        }),
      ).rejects.toThrow("This task is deleted and read-only");
      await expect(
        f.asUser.mutation(api.sessions.updateWork, {
          id: f.taskId,
          title: "Renamed",
        }),
      ).rejects.toThrow("This task is deleted and read-only");
      const row = await f.t.run((ctx) => ctx.db.get(f.taskId));
      expect(row?.workStatus).toBe("todo");
      expect(row?.title).toBe("Archived by mistake");
    },
    TIMEOUT_MS,
  );
});
