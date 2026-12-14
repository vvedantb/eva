import { convexTest } from "convex-test";
import workflow from "@convex-dev/workflow/test";
import { afterEach, beforeEach, describe, expect, test, vi } from "bun:test";
import { api, internal } from "../convex/_generated/api";
import type { Id } from "../convex/_generated/dataModel";
import schema from "../convex/schema";
import { closeTurn, openSessionChatTurn } from "../convex/_chat/turnStore";
import { drainSessionChatQueues } from "../convex/_queues/helpers";
import { modules } from "./_helpers/convexModules";

const TIMEOUT_MS = 30_000;
const CLERK_ID = "clerk|task-status-lifecycle";

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["setTimeout"] });
});
afterEach(() => {
  vi.useRealTimers();
});

async function fixture(project = false) {
  const t = convexTest(schema, modules);
  workflow.register(t);
  const ids = await t.run(async (ctx) => {
    const now = Date.now();
    const userId = await ctx.db.insert("users", { clerkId: CLERK_ID });
    const repoId = await ctx.db.insert("githubRepos", {
      owner: "vvedantb",
      name: "eva",
      installationId: 1,
      connectedBy: userId,
      defaultModel: "claude:opus",
    });
    const projectId = project
      ? await ctx.db.insert("projects", {
          repoId,
          userId,
          title: "Project",
          rawInput: "Project",
          numId: 1,
        })
      : undefined;
    const taskId = await ctx.db.insert("agentTasks", {
      repoId,
      projectId,
      title: "Clean up the flag",
      status: "todo",
      taskNumber: project ? 1 : undefined,
      numId: 1,
      createdAt: now,
      updatedAt: now,
      createdBy: userId,
    });
    return { userId, repoId, projectId, taskId };
  });
  const asUser = t.withIdentity({ subject: CLERK_ID });
  const task = async () => {
    const row = await t.run((ctx) => ctx.db.get(ids.taskId));
    if (!row) throw new Error("task missing");
    return row;
  };
  const chat = () =>
    asUser.mutation(api.sessions.ensureOwned, {
      owner: { kind: "task", taskId: ids.taskId },
    });
  const queued = async () => {
    const { chatId } = await chat();
    return t.run((ctx) =>
      ctx.db
        .query("queuedMessages")
        .withIndex("by_parent_and_order", (q) => q.eq("parentId", chatId))
        .collect(),
    );
  };
  /** Opens a plain chat turn: a Run started now waits behind it. */
  const openLiveTurn = async () => {
    const { sessionId, chatId } = await chat();
    return t.run((ctx) =>
      openSessionChatTurn(ctx, {
        chatId,
        sessionId,
        streamingEntityId: String(chatId),
        model: "claude:opus",
        repoId: ids.repoId,
      }),
    );
  };
  /** A task-mode turn that opens and closes in `state`. */
  const runTurn = async (state: "done" | "error") => {
    const { sessionId, chatId } = await chat();
    await t.run(async (ctx) => {
      for (const row of await ctx.db
        .query("queuedMessages")
        .withIndex("by_parent_and_order", (q) => q.eq("parentId", chatId))
        .collect()) {
        await ctx.db.delete(row._id);
      }
      const turnId = await openSessionChatTurn(ctx, {
        chatId,
        sessionId,
        streamingEntityId: String(chatId),
        model: "claude:opus",
        repoId: ids.repoId,
        taskRun: { mode: "implementation" },
      });
      const turn = await ctx.db.get(turnId);
      if (turn) await closeTurn(ctx, turn, state);
    });
  };
  return { t, asUser, ids, task, chat, queued, openLiveTurn, runTurn };
}

describe("a task's queued Run that goes away without a turn", () => {
  test(
    "removing the queued Run moves the task back to To Do",
    async () => {
      const f = await fixture();
      await f.openLiveTurn();
      await f.asUser.mutation(api.agentTasks.startExecution, {
        id: f.ids.taskId,
      });
      expect((await f.task()).status).toBe("in_progress");
      const [row] = await f.queued();
      if (!row) throw new Error("no queued run");
      await f.asUser.mutation(api.queuedMessages.remove, { id: row._id });
      expect((await f.task()).status).toBe("todo");
    },
    TIMEOUT_MS,
  );

  test(
    "a queued Run that cannot start moves the task back to To Do",
    async () => {
      const f = await fixture();
      const turnId = await f.openLiveTurn();
      await f.asUser.mutation(api.agentTasks.startExecution, {
        id: f.ids.taskId,
      });
      const [row] = await f.queued();
      if (!row) throw new Error("no queued run");
      const { sessionId, chatId } = await f.chat();
      await f.t.run(async (ctx) => {
        const goneAccount = await ctx.db.insert("userProviderAccounts", {
          userId: f.ids.userId,
          provider: "claude",
          label: "Gone",
          credentials: [],
          createdAt: 0,
          updatedAt: 0,
        });
        await ctx.db.delete(goneAccount);
        await ctx.db.patch(row._id, { providerAccountId: goneAccount });
        const turn = await ctx.db.get(turnId);
        if (turn) await closeTurn(ctx, turn, "done");
        await drainSessionChatQueues(ctx, sessionId, chatId);
      });
      expect(await f.queued()).toEqual([]);
      expect((await f.task()).status).toBe("todo");
    },
    TIMEOUT_MS,
  );

  test(
    "an answer whose run cannot start leaves the task To Do, not In Progress",
    async () => {
      const f = await fixture(true);
      await f.t.run((ctx) =>
        ctx.db.patch(f.ids.taskId, { status: "in_progress", approvedAt: 1 }),
      );
      await f.t.mutation(internal._projects.reports.fileReportFromTask, {
        taskId: f.ids.taskId,
        kind: "ask",
        text: "Which API?",
      });
      await f.t.run((ctx) => ctx.db.delete(f.ids.repoId));
      const projectId = f.ids.projectId;
      if (!projectId) throw new Error("no project");
      await f.t.mutation(internal._projects.reports.answerAskAsCoordinator, {
        taskId: f.ids.taskId,
        projectId,
        userId: f.ids.userId,
        message: "v2",
      });
      expect((await f.task()).status).toBe("todo");
    },
    TIMEOUT_MS,
  );
});

describe("every task status change goes through one transition", () => {
  test(
    "a person cannot move a task back to Draft",
    async () => {
      const f = await fixture();
      await expect(
        f.asUser.mutation(api.agentTasks.updateStatus, {
          id: f.ids.taskId,
          status: "draft",
        }),
      ).rejects.toThrow();
      expect((await f.task()).status).toBe("todo");
    },
    TIMEOUT_MS,
  );
});

describe("a task handed to the coordinator", () => {
  test(
    "stops being handed once it leaves To Do, so the scheduler can start it again",
    async () => {
      const f = await fixture(true);
      const projectId = f.ids.projectId;
      if (!projectId) throw new Error("no project");
      await f.t.run((ctx) =>
        ctx.db.patch(f.ids.taskId, { approvedAt: 1, handedToCoordinatorAt: 1 }),
      );
      await f.asUser.mutation(api.agentTasks.startExecution, {
        id: f.ids.taskId,
      });
      await f.runTurn("done");
      expect((await f.task()).status).toBe("business_review");
      await f.asUser.mutation(api.agentTasks.updateStatus, {
        id: f.ids.taskId,
        status: "todo",
      });
      expect((await f.task()).handedToCoordinatorAt).toBeUndefined();
      await f.t.mutation(internal.buildWorkflow.scheduleReadyTasks, {
        projectId,
      });
      expect((await f.task()).status).toBe("in_progress");
    },
    TIMEOUT_MS,
  );
});

describe("archiving a task", () => {
  test(
    "stops its queued Run",
    async () => {
      const f = await fixture();
      await f.openLiveTurn();
      await f.asUser.mutation(api.agentTasks.startExecution, {
        id: f.ids.taskId,
      });
      expect(await f.queued()).toHaveLength(1);
      await f.asUser.mutation(api.agentTasks.archive, { id: f.ids.taskId });
      expect(await f.queued()).toEqual([]);
      expect((await f.task()).status).toBe("todo");
    },
    TIMEOUT_MS,
  );
});

describe("rescheduling a task", () => {
  test(
    "refuses a task that is not To Do, as scheduling does",
    async () => {
      const f = await fixture();
      await f.asUser.mutation(api.agentTasks.updateStatus, {
        id: f.ids.taskId,
        status: "done",
      });
      await expect(
        f.asUser.mutation(api.agentTasks.updateScheduledExecution, {
          id: f.ids.taskId,
          scheduledAt: Date.now() + 60_000,
        }),
      ).rejects.toThrow("Only todo tasks can be scheduled");
      expect((await f.task()).run).toBeUndefined();
    },
    TIMEOUT_MS,
  );
});
