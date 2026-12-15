import { convexTest } from "convex-test";
import { describe, expect, test } from "bun:test";
import { api } from "../convex/_generated/api";
import type { Id } from "../convex/_generated/dataModel";
import schema from "../convex/schema";
import {
  copyTaskActivityToChat,
  logTaskEvent,
} from "../convex/_agentTasks/taskEvents";
import { firstUserMessagePreview } from "../convex/_messages/preview";
import { findOpenChatQuestion } from "../convex/pendingQuestions";
import { insertStandaloneSession } from "../convex/_sessions/sessionTask";
import { modules } from "./_helpers/convexModules";

const CLERK_ID = "clerk|task-events";

async function fixture() {
  const t = convexTest(schema, modules);
  const ids = await t.run(async (ctx) => {
    const userId = await ctx.db.insert("users", {
      clerkId: CLERK_ID,
      firstName: "Priya",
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
      createdBy: userId,
      title: "Promo box",
      status: "closed",
      numId: 1,
    });
    const session = await ctx.db.get(sessionId);
    if (session?.owner.kind !== "standalone") throw new Error("no task");
    const chatId = await ctx.db.insert("sessionChats", {
      sessionId,
      repoId,
      userId,
    });
    await ctx.db.insert("messages", {
      parentId: chatId,
      role: "user",
      content: "Move the promo box.",
      timestamp: 1_000,
      userId,
    });
    await ctx.db.insert("messages", {
      parentId: chatId,
      role: "assistant",
      content: "Which page?",
      timestamp: 2_000,
      pendingQuestion: '{"question":"Which page?"}',
    });
    return { userId, chatId, taskId: session.owner.taskId };
  });
  return { t, asUser: t.withIdentity({ subject: CLERK_ID }), ...ids };
}

async function eventRows(
  t: ReturnType<typeof convexTest>,
  chatId: Id<"sessionChats">,
) {
  return await t.run(async (ctx) =>
    (
      await ctx.db
        .query("messages")
        .withIndex("by_parent", (q) => q.eq("parentId", chatId))
        .collect()
    ).filter((row) => row.taskEvent !== undefined),
  );
}

describe("task events in the chat", () => {
  test("a person's edit writes an event line into the task's chat", async () => {
    const { t, asUser, chatId, taskId } = await fixture();
    await asUser.mutation(api.agentTasks.update, {
      id: taskId,
      title: "Promo box on mobile",
    });
    const rows = await eventRows(t, chatId);
    expect(rows).toHaveLength(1);
    expect(rows[0]?.taskEvent).toMatchObject({
      field: "title",
      oldValue: "Promo box",
      newValue: "Promo box on mobile",
    });
    const shown = await asUser.query(api.messages.listTaskEvents, {
      parentId: chatId,
    });
    expect(shown).toMatchObject([
      { field: "title", newValue: "Promo box on mobile", actorName: "Priya" },
    ]);
  }, 30_000);

  test("a run's status change writes nothing; a PR result does", async () => {
    const { t, chatId, taskId } = await fixture();
    await t.run(async (ctx) => {
      await logTaskEvent(
        ctx,
        taskId,
        { kind: "auto" },
        { field: "status", oldValue: "todo", newValue: "in_progress" },
      );
    });
    expect(await eventRows(t, chatId)).toHaveLength(0);
    await t.run(async (ctx) => {
      await logTaskEvent(
        ctx,
        taskId,
        { kind: "pr" },
        { field: "pr", oldValue: undefined, newValue: "merged" },
      );
    });
    const rows = await eventRows(t, chatId);
    expect(rows).toHaveLength(1);
    expect(rows[0]?.taskEvent?.actorId).toBeUndefined();
  }, 30_000);

  test("event lines stay out of the transcript, previews and turn logic", async () => {
    const { t, asUser, userId, chatId, taskId } = await fixture();
    await t.run(async (ctx) => {
      await logTaskEvent(
        ctx,
        taskId,
        { kind: "person", userId },
        { field: "status", oldValue: "todo", newValue: "in_progress" },
      );
    });
    expect(await eventRows(t, chatId)).toHaveLength(1);
    const transcript = await asUser.query(api.messages.listByParent, {
      parentId: chatId,
      tail: 10,
    });
    expect(transcript.map((row) => row.content)).toEqual([
      "Move the promo box.",
      "Which page?",
    ]);
    const open = await t.run(async (ctx) => ({
      question: await findOpenChatQuestion(ctx.db, chatId),
      preview: await firstUserMessagePreview(ctx.db, chatId),
    }));
    expect(open.question?.content).toBe("Which page?");
    expect(open.preview).toBe("Move the promo box.");
  }, 30_000);

  test("the migration copies activity at its own time, once", async () => {
    const { t, userId, chatId, taskId } = await fixture();
    const [personRow, autoRow, prRow] = await t.run(async (ctx) =>
      Promise.all([
        ctx.db.insert("taskActivity", {
          taskId,
          field: "priority",
          oldValue: "low",
          newValue: "high",
          userId,
          createdAt: 1_500,
        }),
        ctx.db.insert("taskActivity", {
          taskId,
          field: "status",
          oldValue: "todo",
          newValue: "in_progress",
          createdAt: 1_600,
        }),
        ctx.db.insert("taskActivity", {
          taskId,
          field: "pr",
          newValue: "closed",
          createdAt: 1_700,
        }),
      ]),
    );
    const migrate = () =>
      t.run(async (ctx) => {
        const rows = await Promise.all(
          [personRow, autoRow, prRow].map((id) => ctx.db.get(id)),
        );
        await Promise.all(
          rows.map((row) => (row ? copyTaskActivityToChat(ctx, row) : false)),
        );
      });
    await migrate();
    await migrate();
    const rows = await eventRows(t, chatId);
    const byTime = rows.toSorted((a, b) => a.timestamp - b.timestamp);
    expect(byTime.map((row) => [row.taskEvent?.field, row.timestamp])).toEqual([
      ["priority", 1_500],
      ["pr", 1_700],
    ]);
    const marks = await t.run(async (ctx) =>
      Promise.all([personRow, autoRow].map((id) => ctx.db.get(id))),
    );
    expect(marks.map((row) => row?.movedToChat)).toEqual([true, undefined]);
  }, 30_000);
});
