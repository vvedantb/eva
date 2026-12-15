import { convexTest } from "convex-test";
import { describe, expect, test } from "bun:test";
import schema from "../convex/schema";
import { modules } from "./_helpers/convexModules";
import {
  drainMovedTaskComment,
  dropCommentDraft,
  dropStaleCommentNotification,
  moveTaskComments,
  retargetCommentNotification,
} from "../convex/_migrations/commentsToReplies";
import { ensureWorkSession } from "../convex/_sessions/ownedSession";

const TIMEOUT_MS = 30_000;

async function fixture() {
  const t = convexTest(schema, modules);
  const ids = await t.run(async (ctx) => {
    const creatorId = await ctx.db.insert("users", { clerkId: "clerk|c2r-creator" });
    const adaId = await ctx.db.insert("users", { clerkId: "clerk|c2r-ada" });
    const repoId = await ctx.db.insert("githubRepos", {
      owner: "vvedantb",
      name: "comments-to-replies",
      installationId: 1,
      connectedBy: creatorId,
    });
    const taskId = await ctx.db.insert("agentTasks", {
      title: "Fix login",
      description: "The button does nothing",
      status: "todo",
      repoId,
      numId: 7,
      createdAt: 1_000,
      updatedAt: 1_000,
      createdBy: creatorId,
    });
    const comment = (content: string, createdAt: number, extra = {}) =>
      ctx.db.insert("taskComments", {
        taskId,
        content,
        createdAt,
        authorId: adaId,
        ...extra,
      });
    const second = await comment("Second", 3_000);
    const first = await comment("First", 2_000);
    const reply = await comment("Reply to first", 4_000, { parentId: first });
    const deleted = await comment("gone", 2_500, { deletedAt: 2_600 });
    const note = await ctx.db.insert("taskComments", {
      taskId,
      content: "PR was merged on GitHub.",
      createdAt: 5_000,
    });
    const mentionId = await ctx.db.insert("notifications", {
      userId: creatorId,
      type: "mention",
      title: "Ada mentioned you in a comment",
      read: false,
      createdAt: 3_000,
      repoId,
      commentId: second,
    });
    const orphanId = await ctx.db.insert("notifications", {
      userId: creatorId,
      type: "comment_added",
      title: 'New comment on "Fix login"',
      read: false,
      createdAt: 5_000,
      repoId,
      commentId: note,
    });
    return { creatorId, adaId, repoId, taskId, first, second, reply, deleted, note, mentionId, orphanId };
  });
  return { t, ...ids };
}

describe("dataMigrations:commentsToReplies", () => {
  test(
    "moves a task's comments under its prompt, oldest first, once",
    async () => {
      const f = await fixture();
      await f.t.run((ctx) => moveTaskComments(ctx, f.taskId));
      await f.t.run((ctx) => moveTaskComments(ctx, f.taskId));

      const result = await f.t.run(async (ctx) => {
        const messages = await ctx.db.query("messages").collect();
        const comments = await ctx.db.query("taskComments").collect();
        const participants = await ctx.db.query("threadParticipants").collect();
        return { messages, comments, participants };
      });
      const root = result.messages.find((m) => m.replyTo === undefined);
      const replies = result.messages
        .filter((m) => m.replyTo !== undefined)
        .sort((a, b) => a._creationTime - b._creationTime);

      expect(root).toMatchObject({
        role: "user",
        userId: f.creatorId,
        timestamp: 1_000,
        content: "Fix login\n\nThe button does nothing",
        replyCount: 3,
        lastReplyAt: 4_000,
        replierIds: [f.adaId],
      });
      expect(replies.map((m) => [m.content, m.timestamp, m.replyTo])).toEqual([
        ["First", 2_000, root?._id],
        ["Second", 3_000, root?._id],
        ["Reply to first", 4_000, root?._id],
      ]);
      expect(result.comments.map((c) => c._id).sort()).toEqual(
        [f.first, f.second, f.reply].sort(),
      );
      expect(result.comments.every((c) => c.movedToMessageId !== undefined)).toBe(true);
      expect(result.participants.map((p) => p.userId).sort()).toEqual(
        [f.creatorId, f.adaId].sort(),
      );
    },
    TIMEOUT_MS,
  );

  test(
    "threads under the chat's first person message when there is one",
    async () => {
      const f = await fixture();
      const promptId = await f.t.run(async (ctx) => {
        const task = await ctx.db.get(f.taskId);
        if (!task) throw new Error("no task");
        const { mainChat } = await ensureWorkSession(ctx, { kind: "task", task });
        return ctx.db.insert("messages", {
          parentId: mainChat._id,
          role: "user",
          content: "Run it",
          timestamp: 1_500,
          userId: f.creatorId,
        });
      });
      await f.t.run((ctx) => moveTaskComments(ctx, f.taskId));
      const replyRoots = await f.t.run(async (ctx) =>
        (await ctx.db.query("messages").collect())
          .filter((m) => m.replyTo !== undefined)
          .map((m) => m.replyTo),
      );
      expect(replyRoots).toEqual([promptId, promptId, promptId]);
    },
    TIMEOUT_MS,
  );

  test(
    "points a mention at the thread and drops a notification whose comment is gone",
    async () => {
      const f = await fixture();
      await f.t.run((ctx) => moveTaskComments(ctx, f.taskId));
      await f.t.run(async (ctx) => {
        for (const id of [f.mentionId, f.orphanId]) {
          const row = await ctx.db.get(id);
          if (row) await retargetCommentNotification(ctx, row);
        }
      });
      const [mention, orphan, rootId] = await f.t.run(async (ctx) => [
        await ctx.db.get(f.mentionId),
        await ctx.db.get(f.orphanId),
        (await ctx.db.query("messages").collect()).find((m) => m.replyTo === undefined)?._id,
      ]);
      expect(orphan).toBeNull();
      expect(mention).toMatchObject({
        type: "mention",
        threadRootId: rootId,
        chatTarget: f.taskId,
      });
      expect(mention?.commentId).toBeUndefined();
      expect(mention?.href).toMatch(/\/sessions\/\d+\/replies\?thread=/);
    },
    TIMEOUT_MS,
  );

  test(
    "clears what is left after the move: moved comments, stale notifications, comment drafts",
    async () => {
      const f = await fixture();
      await f.t.run(async (ctx) => {
        await ctx.db.insert("notifications", {
          userId: f.creatorId,
          type: "comment_reply",
          title: "Old reply with no comment id",
          read: false,
          createdAt: 6_000,
        });
        await ctx.db.insert("drafts", {
          userId: f.adaId,
          repoId: f.repoId,
          kind: "taskComment",
          taskId: f.taskId,
          content: "half a comment",
          updatedAt: 6_000,
        });
      });
      await f.t.run((ctx) => moveTaskComments(ctx, f.taskId));
      await f.t.run(async (ctx) => {
        for (const row of await ctx.db.query("notifications").collect()) {
          await retargetCommentNotification(ctx, row);
        }
        for (const row of await ctx.db.query("notifications").collect()) {
          await dropStaleCommentNotification(ctx, row);
        }
        for (const row of await ctx.db.query("taskComments").collect()) {
          await drainMovedTaskComment(ctx, row);
        }
        for (const row of await ctx.db.query("drafts").collect()) {
          await dropCommentDraft(ctx, row);
        }
      });
      const left = await f.t.run(async (ctx) => ({
        comments: await ctx.db.query("taskComments").collect(),
        drafts: await ctx.db.query("drafts").collect(),
        notifications: await ctx.db.query("notifications").collect(),
      }));
      expect(left.comments).toEqual([]);
      expect(left.drafts).toEqual([]);
      expect(left.notifications.map((n) => [n._id, n.type, n.commentId])).toEqual([
        [f.mentionId, "mention", undefined],
      ]);
    },
    TIMEOUT_MS,
  );
});
