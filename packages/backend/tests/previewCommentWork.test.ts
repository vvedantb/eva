import { convexTest } from "convex-test";
import workflow from "@convex-dev/workflow/test";
import { afterEach, beforeEach, describe, expect, test, vi } from "bun:test";
import { coordinatorWakeMessage } from "@eva/shared";
import { api, internal } from "../convex/_generated/api";
import schema from "../convex/schema";
import { DEFAULT_AI_MODEL } from "../convex/validators";
import { commentHintLines } from "../convex/_projects/commentTasks";
import { requestCoordinatorWake } from "../convex/_projects/coordinatorWake";
import { splitCoordinatorTurnReply } from "../convex/_projects/replyParts";
import { closeTurn, openSessionChatTurn } from "../convex/_chat/turnStore";
import { ensureOwnerChat } from "../convex/_sessions/ownedSession";
import { createProjectSession } from "./_helpers/projectSessions";
import { modules } from "./_helpers/convexModules";

const TIMEOUT_MS = 30_000;
const CLERK_ID = "clerk|preview-comment-work";

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["setTimeout"] });
  process.env.WEB_APP_URL = "https://eva.test";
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
      owner: "vvedantb",
      name: "eva",
      installationId: 1,
      connectedBy: userId,
    });
    const projectId = await ctx.db.insert("projects", {
      repoId,
      userId,
      title: "Project",
      rawInput: "Project",
      numId: 1,
    });
    const project = await ctx.db.get(projectId);
    if (!project) throw new Error("project missing");
    const taskId = await createProjectSession(ctx, {
      repoId,
      projectId,
      title: "Filters",
      workStatus: "in_progress",
      approvedAt: 1,
      createdBy: userId,
    });
    const { session, chat } = await ensureOwnerChat(ctx, { kind: "project", project });
    const commentId = await ctx.db.insert("messages", {
      parentId: chat._id,
      role: "user",
      content: "Bring back the four filters\n\n[Annotated <div.m> on /finder]",
      timestamp: Date.now(),
      userId,
      annotation: { element: "div.m", pagePath: "/finder" },
    });
    return { userId, repoId, projectId, taskId, coordinatorId: session._id, chatId: chat._id, commentId };
  });
  return { t, asUser: t.withIdentity({ subject: CLERK_ID }), ...ids };
}

type Fixture = Awaited<ReturnType<typeof fixture>>;

async function coordinatorTurn(f: Fixture, reply: string, prompt?: string) {
  return await f.t.run(async (ctx) => {
    const placeholderMessageId = await ctx.db.insert("messages", {
      parentId: f.chatId,
      role: "assistant",
      content: reply,
      timestamp: Date.now(),
    });
    const turnId = await openSessionChatTurn(ctx, {
      chatId: f.chatId,
      sessionId: f.coordinatorId,
      streamingEntityId: String(f.chatId),
      model: DEFAULT_AI_MODEL,
      repoId: f.repoId,
      placeholderMessageId,
      prompt,
    });
    const turn = await ctx.db.get(turnId);
    if (!turn) throw new Error("turn missing");
    return { turn, placeholderMessageId };
  });
}

describe("a preview comment's work in a project", () => {
  test(
    "a comment in the coordinator's chat links to the project's Preview tab",
    async () => {
      const f = await fixture();
      await f.t.run((ctx) => ctx.db.patch(f.coordinatorId, { numId: 427 }));
      expect(
        await f.asUser.query(api.previewComments.links, { chatId: f.chatId }),
      ).toMatchObject({
        chatUrl: "https://eva.test/vvedantb/eva/projects/1",
        previewUrl: "https://eva.test/vvedantb/eva/projects/1/preview",
      });
    },
    TIMEOUT_MS,
  );

  test(
    "the coordinator's result on a wake turn shows in the comment's thread, with its question",
    async () => {
      const f = await fixture();
      const dispatch = await coordinatorTurn(f, "I asked task #1 to do it.");
      await f.t.run((ctx) => ctx.db.patch(f.commentId, { answerId: dispatch.placeholderMessageId }));
      await f.t.mutation(internal._projects.exchange.recordCoordinatorSend, {
        projectId: f.projectId,
        sessionId: f.taskId,
        message: "Bring back the four filters.",
      });
      await f.t.run(async (ctx) => {
        await ctx.db.patch(dispatch.placeholderMessageId, { finishedAt: Date.now() });
        await closeTurn(ctx, dispatch.turn, "done");
        await requestCoordinatorWake(ctx, {
          projectId: f.projectId,
          reason: "turn_end",
          sessionId: f.taskId,
          key: "turn_end:1",
          text: "Task #1 finished a turn.",
        });
      });
      await f.t.mutation(internal._projects.coordinatorWakeDelivery.deliverCoordinatorWakes, {
        projectId: f.projectId,
      });
      const wakePrompt = await f.t.run(async (ctx) => {
        const queued = await ctx.db.query("queuedMessages").collect();
        return queued.find((row) => row.systemSender?.kind === "projectUpdate")?.content;
      });
      expect(wakePrompt).toContain(`Preview comment ${f.commentId}`);
      expect(wakePrompt).toContain(`<reply to="${f.commentId}">`);

      const wake = await coordinatorTurn(
        f,
        `<reply to="${f.commentId}">The four filters are back. Open [the task](/vvedantb/eva/projects/1/2).</reply>`,
        wakePrompt,
      );
      await f.t.run(async (ctx) => {
        await ctx.db.patch(wake.placeholderMessageId, { finishedAt: Date.now() });
        const [session, chat] = await Promise.all([
          ctx.db.get(f.coordinatorId),
          ctx.db.get(f.chatId),
        ]);
        if (!session || !chat) throw new Error("coordinator chat missing");
        await splitCoordinatorTurnReply(ctx, { session, chat, turn: wake.turn });
        await ctx.db.patch(f.chatId, {
          pinnedQuestion: {
            payload: JSON.stringify({
              questions: [
                {
                  question: "Keep the warning icon?",
                  header: "Icon",
                  multiSelect: false,
                  options: [
                    { label: "Keep", description: "" },
                    { label: "Drop", description: "" },
                  ],
                },
              ],
            }),
            askedAt: 1,
            messageId: wake.placeholderMessageId,
          },
        });
      });

      const thread = await f.asUser.query(api.threads.posts, { rootId: f.commentId });
      const posts = thread?.posts ?? [];
      expect(posts.map((post) => post.text)).toEqual([
        "I asked task #1 to do it.",
        expect.stringContaining("The four filters are back."),
      ]);
      expect(posts[1]?.text).toContain("](https://eva.test/vvedantb/eva/projects/1/2)");
      const [listed] = await f.asUser.query(api.previewComments.list, { chatId: f.chatId });
      expect(listed?.kind === "message" ? listed.reply : undefined).toEqual({
        status: "done",
        excerpt: "The four filters are back. Open the task.",
      });

      expect(listed?.kind === "message" ? listed.replies : undefined).toBe(2);
      const { mainChat, notified } = await f.t.run(async (ctx) => {
        const [messages, notifications] = await Promise.all([
          ctx.db.query("messages").collect(),
          ctx.db.query("notifications").collect(),
        ]);
        return {
          mainChat: messages.filter((row) => row.parentId === f.chatId && row.replyTo === undefined),
          notified: notifications.filter((row) => row.threadRootId === f.commentId),
        };
      });
      expect(mainChat.some((row) => row.content.includes("filters are back"))).toBe(false);
      expect(mainChat.find((row) => row._id === f.commentId)?.replyCount).toBe(1);
      expect(notified.map((row) => row.userId)).toEqual([f.userId]);

      const question = await f.asUser.query(api.threads.question, { rootId: f.commentId });
      expect(question?.kind).toBe("pinned");
      expect(question?.questions.map((entry) => entry.question)).toEqual(["Keep the warning icon?"]);
      await f.asUser.mutation(api.threads.answerQuestion, {
        rootId: f.commentId,
        target: { kind: "pinned", askedAt: 1 },
        answer: "Q: Keep the warning icon?\nA: Keep",
      });
      expect(await f.asUser.query(api.threads.question, { rootId: f.commentId })).toBeNull();
      const sent = await f.t.run(async (ctx) => {
        const [messages, queued] = await Promise.all([
          ctx.db.query("messages").collect(),
          ctx.db.query("queuedMessages").collect(),
        ]);
        return [...messages, ...queued].some((row) => row.content.includes("A: Keep"));
      });
      expect(sent).toBe(true);
    },
    TIMEOUT_MS,
  );

  test(
    "the captures a comment's answer names move to its thread and the others stay on the report",
    async () => {
      const f = await fixture();
      const { iconId, footerId, reportId } = await f.t.run(async (ctx) => {
        await ctx.db.insert("previewCommentTasks", {
          commentId: f.commentId,
          sessionId: f.taskId,
          linkedAt: Date.now() - 1_000,
        });
        const [iconId, footerId] = await Promise.all(
          ["icon", "footer"].map((name) =>
            ctx.storage.store(new Blob([name], { type: "image/png" })),
          ),
        );
        if (!iconId || !footerId) throw new Error("capture missing");
        const reportId = await ctx.db.insert("messages", {
          parentId: f.chatId,
          role: "user",
          content: "Icon and footer done.",
          timestamp: Date.now(),
          userId: f.userId,
          coordinatorLink: {
            projectId: f.projectId,
            sessionId: f.taskId,
            direction: "to_coordinator",
          },
          mediaStorageIds: [iconId, footerId],
          mediaNames: { [iconId]: "icon.png", [footerId]: "footer.png" },
          mediaChapters: {
            [iconId]: [{ at: 1, title: "The icon shows", result: "passed" }],
            [footerId]: [{ at: 2, title: "The footer shows" }],
          },
        });
        return { iconId, footerId, reportId };
      });
      const [hint] = await f.t.run((ctx) => commentHintLines(ctx.db, [f.taskId]));
      expect(hint).toContain(`<reply to="${f.commentId}" captures="icon.png, footer.png">`);

      const wake = await coordinatorTurn(
        f,
        `<reply to="${f.commentId}" captures="icon.png, missing.png">The icon is in.</reply>\nThe footer is done too.`,
        coordinatorWakeMessage(["- Task #1 finished a turn."]),
      );
      const report = await f.t.run(async (ctx) => {
        const [session, chat] = await Promise.all([
          ctx.db.get(f.coordinatorId),
          ctx.db.get(f.chatId),
        ]);
        if (!session || !chat) throw new Error("coordinator chat missing");
        await splitCoordinatorTurnReply(ctx, { session, chat, turn: wake.turn });
        return await ctx.db.get(reportId);
      });
      expect(report).toMatchObject({
        content: "Icon and footer done.",
        mediaStorageIds: [footerId],
        mediaNames: { [footerId]: "footer.png" },
        mediaChapters: { [footerId]: [{ at: 2, title: "The footer shows" }] },
      });
      const answer = await f.t.run(async (ctx) =>
        (await ctx.db.query("messages").collect()).find((row) => row.replyTo === f.commentId),
      );
      expect(answer).toMatchObject({
        content: "The icon is in.",
        mediaStorageIds: [iconId],
        mediaNames: { [iconId]: "icon.png" },
        mediaChapters: {
          [iconId]: [{ at: 1, title: "The icon shows", result: "passed" }],
        },
      });
    },
    TIMEOUT_MS,
  );

  test(
    "project news in the same update stays in the main chat",
    async () => {
      const f = await fixture();
      const wake = await coordinatorTurn(
        f,
        `<reply to="${f.commentId}">The filters are back.</reply>\nPR 7 is ready to merge.`,
        coordinatorWakeMessage(["- Task #1 finished a turn."]),
      );
      const rows = await f.t.run(async (ctx) => {
        const [session, chat] = await Promise.all([
          ctx.db.get(f.coordinatorId),
          ctx.db.get(f.chatId),
        ]);
        if (!session || !chat) throw new Error("coordinator chat missing");
        await splitCoordinatorTurnReply(ctx, { session, chat, turn: wake.turn });
        const messages = await ctx.db.query("messages").collect();
        return messages
          .filter((row) => row.role === "assistant")
          .map((row) => ({ id: row._id, text: row.content, replyTo: row.replyTo }));
      });
      expect(rows).toEqual([
        { id: wake.placeholderMessageId, text: "PR 7 is ready to merge.", replyTo: undefined },
        { id: expect.any(String), text: "The filters are back.", replyTo: f.commentId },
      ]);
    },
    TIMEOUT_MS,
  );

  test(
    "a chat message steered into a comment's turn is answered in the chat",
    async () => {
      const f = await fixture();
      const askId = await f.t.run((ctx) =>
        ctx.db.insert("messages", {
          parentId: f.chatId,
          role: "user",
          content: "When do we ship?",
          timestamp: Date.now(),
          userId: f.userId,
        }),
      );
      const { turn, placeholderMessageId } = await coordinatorTurn(
        f,
        `<reply to="${f.commentId}">I sent it to task 1.</reply><reply to="${askId}">On Friday.</reply>`,
      );
      const rows = await f.t.run(async (ctx) => {
        await ctx.db.patch(placeholderMessageId, { replyTo: f.commentId });
        const [session, chat] = await Promise.all([
          ctx.db.get(f.coordinatorId),
          ctx.db.get(f.chatId),
        ]);
        if (!session || !chat) throw new Error("coordinator chat missing");
        await splitCoordinatorTurnReply(ctx, { session, chat, turn: { ...turn, replyTo: f.commentId } });
        const messages = await ctx.db.query("messages").collect();
        return messages
          .filter((row) => row.role === "assistant")
          .map((row) => ({ text: row.content, replyTo: row.replyTo }));
      });
      expect(rows).toEqual([
        { text: "I sent it to task 1.", replyTo: f.commentId },
        { text: "On Friday.", replyTo: undefined },
      ]);
    },
    TIMEOUT_MS,
  );

  test(
    "the migration moves old follow-ups into the thread once and leaves the direct reply",
    async () => {
      const f = await fixture();
      const ids = await f.t.run(async (ctx) => {
        const reply = (timestamp: number, content: string) =>
          ctx.db.insert("messages", {
            parentId: f.chatId,
            role: "assistant",
            content,
            timestamp,
            finishedAt: timestamp + 50,
            replyQuote: { messageId: f.commentId, text: "Bring back the four filters" },
          });
        const answerId = await reply(1_000, "Sent to a task.");
        await ctx.db.patch(f.commentId, { answerId });
        return { answerId, followUpId: await reply(2_000, "The filters are back.") };
      });
      const migrate = () =>
        f.t.mutation(internal.dataMigrations.moveCommentFollowUpsToThreads, {
          cursor: null,
          dryRun: false,
          oneBatchOnly: true,
        });
      await migrate();
      await migrate();
      const after = await f.t.run(async (ctx) => ({
        answer: (await ctx.db.get(ids.answerId))?.replyTo,
        followUp: (await ctx.db.get(ids.followUpId))?.replyTo,
        comment: await ctx.db.get(f.commentId),
        notifications: await ctx.db.query("notifications").collect(),
      }));
      expect(after.answer).toBeUndefined();
      expect(after.followUp).toBe(f.commentId);
      expect(after.comment).toMatchObject({ replyCount: 1, lastReplyAt: 2_050 });
      expect(after.notifications).toEqual([]);
    },
    TIMEOUT_MS,
  );

  test(
    "an answered comment leaves the next updates until more work is sent for it",
    async () => {
      const f = await fixture();
      const link = (linkedAt: number) =>
        f.t.run(async (ctx) => {
          const existing = await ctx.db.query("previewCommentTasks").first();
          if (existing) await ctx.db.patch(existing._id, { linkedAt });
          else {
            await ctx.db.insert("previewCommentTasks", {
              commentId: f.commentId,
              sessionId: f.taskId,
              linkedAt,
            });
          }
        });
      const reply = (timestamp: number) =>
        f.t.run((ctx) =>
          ctx.db.insert("messages", {
            parentId: f.chatId,
            role: "assistant",
            content: "Reply",
            timestamp,
            finishedAt: timestamp + 50,
            replyQuote: { messageId: f.commentId, text: "Bring back the four filters" },
          }),
        );
      const hints = () => f.t.run((ctx) => commentHintLines(ctx.db, [f.taskId]));

      await link(1_020);
      await reply(1_000);
      expect(await hints()).toHaveLength(1);
      await reply(2_000);
      expect(await hints()).toEqual([]);
      await link(3_000);
      expect(await hints()).toHaveLength(1);
    },
    TIMEOUT_MS,
  );

  test(
    "the Replies list shows a preview comment with its card and a chat thread as a thread",
    async () => {
      const f = await fixture();
      const chatRootId = await f.t.run(async (ctx) => {
        await ctx.db.patch(f.commentId, { replyCount: 2, lastReplyAt: 300 });
        return ctx.db.insert("messages", {
          parentId: f.chatId,
          role: "user",
          content: "Ship it?",
          timestamp: 100,
          userId: f.userId,
          replyCount: 1,
          lastReplyAt: 200,
        });
      });
      const threads = await f.asUser.query(api.messages.listThreadSummaries, { parentId: f.chatId });
      expect(
        threads.map((thread) =>
          thread.kind === "preview"
            ? { kind: thread.kind, id: thread.rootId, page: thread.comment.pagePath, replies: thread.comment.replies }
            : { kind: thread.kind, id: thread.rootId, lastReplyAt: thread.lastReplyAt },
        ),
      ).toEqual([
        { kind: "preview", id: f.commentId, page: "/finder", replies: 2 },
        { kind: "chat", id: chatRootId, lastReplyAt: 200 },
      ]);
    },
    TIMEOUT_MS,
  );
});
