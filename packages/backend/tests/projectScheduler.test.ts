import { convexTest } from "convex-test";
import workflow from "@convex-dev/workflow/test";
import { afterEach, beforeEach, describe, expect, test, vi } from "bun:test";
import { api, internal } from "../convex/_generated/api";
import type { Doc, Id } from "../convex/_generated/dataModel";
import schema from "../convex/schema";
import {
  projectTaskDisplayStatus,
  projectTaskNeedsYou,
} from "@eva/shared/projectStatus";
import { sessionSandboxProfile } from "../convex/_sessions/owner";
import { COORDINATOR_VCPUS } from "../convex/_sandbox/provider";
import { modules } from "./_helpers/convexModules";
import { closeTurn, openSessionChatTurn } from "../convex/_chat/turnStore";
import { ensureWorkSession } from "../convex/_sessions/ownedSession";
import { findWorkChat } from "../convex/_sessions/ownerState";
import { handProjectTriageToEva } from "../convex/_migrations/handTriageToEva";
import { STALL_ALERT_TEXT } from "../convex/_chat/stallRetry";

const TIMEOUT_MS = 30_000;
const CLERK_ID = "clerk|project-scheduler";
const OTHER_CLERK_ID = "clerk|project-scheduler-other";

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["setTimeout"] });
});
afterEach(() => {
  vi.useRealTimers();
});

async function fixture(taskCount: number) {
  const t = convexTest(schema, modules);
  workflow.register(t);
  const ids = await t.run(async (ctx) => {
    const userId = await ctx.db.insert("users", { clerkId: CLERK_ID });
    const otherUserId = await ctx.db.insert("users", { clerkId: OTHER_CLERK_ID });
    const repoId = await ctx.db.insert("githubRepos", {
      owner: "vvedantb",
      name: "eva",
      installationId: 1,
      connectedBy: userId,
    });
    const outsideRepoId = await ctx.db.insert("githubRepos", {
      owner: "vvedantb",
      name: "outside",
      installationId: 1,
      connectedBy: userId,
    });
    const lockedRepoId = await ctx.db.insert("githubRepos", {
      owner: "someone",
      name: "private",
      installationId: 2,
      connectedBy: otherUserId,
    });
    const projectId = await ctx.db.insert("projects", {
      repoId,
      userId,
      title: "Project",
      rawInput: "Project",
      numId: 1,
    });
    const tasks: Id<"agentTasks">[] = [];
    for (let i = 1; i <= taskCount; i += 1) {
      tasks.push(
        await ctx.db.insert("agentTasks", {
          repoId,
          projectId,
          title: `Task ${i}`,
          taskNumber: i,
          status: "todo",
          approvedAt: 1,
          numId: i,
          createdAt: 0,
          updatedAt: 0,
          createdBy: userId,
        }),
      );
    }
    return { userId, otherUserId, repoId, outsideRepoId, lockedRepoId, projectId, tasks };
  });
  return { t, asUser: t.withIdentity({ subject: CLERK_ID }), ...ids };
}

type Fixture = Awaited<ReturnType<typeof fixture>>;

const schedule = (f: Fixture) =>
  f.t.mutation(internal.buildWorkflow.scheduleReadyTasks, {
    projectId: f.projectId,
  });

const taskDoc = (f: Fixture, id: Id<"agentTasks">) =>
  f.t.run(async (ctx) => {
    const task = await ctx.db.get(id);
    if (!task) throw new Error("task missing");
    return task;
  });

const statuses = (f: Fixture, ids: readonly Id<"agentTasks">[]) =>
  Promise.all(ids.map(async (id) => (await taskDoc(f, id)).status));

const factsOf = async (f: Fixture, taskId: Id<"agentTasks">) => {
  const rows = await f.asUser.query(api.agentTasks.listByProject, {
    projectId: f.projectId,
  });
  const facts = rows.find((row) => row._id === taskId)?.facts;
  if (!facts) throw new Error("facts missing");
  return facts;
};

async function endRun(
  f: Fixture,
  taskId: Id<"agentTasks">,
  state: "done" | "error",
): Promise<Id<"turns">> {
  return f.t.run(async (ctx) => {
    const task = await ctx.db.get(taskId);
    if (!task) throw new Error("task missing");
    const { session, mainChat } = await ensureWorkSession(ctx, {
      kind: "task",
      task,
    });
    for (const row of await ctx.db
      .query("queuedMessages")
      .withIndex("by_parent_and_order", (q) => q.eq("parentId", mainChat._id))
      .collect()) {
      await ctx.db.delete(row._id);
    }
    const turnId = await openSessionChatTurn(ctx, {
      chatId: mainChat._id,
      sessionId: session._id,
      streamingEntityId: String(mainChat._id),
      model: "claude:opus",
      repoId: f.repoId,
      taskRun: { mode: "implementation" },
    });
    const turn = await ctx.db.get(turnId);
    if (!turn) throw new Error("turn missing");
    await closeTurn(
      ctx,
      turn,
      state,
      state === "error" ? { error: "Tests failed" } : {},
    );
    return turnId;
  });
}

async function failLatestRun(f: Fixture, taskId: Id<"agentTasks">) {
  const turnId = await endRun(f, taskId, "error");
  await f.t.run((ctx) => ctx.db.patch(taskId, { status: "todo", run: undefined }));
  return turnId;
}

async function finishTask(
  f: Fixture,
  taskId: Id<"agentTasks">,
  prState: "open" | "merged",
) {
  await endRun(f, taskId, "done");
  await f.t.run((ctx) =>
    ctx.db.patch(taskId, { status: "done", prState, run: undefined }),
  );
}

describe("project scheduler", () => {
  test(
    "starts every approved task at once, each on its own session",
    async () => {
      const f = await fixture(5);
      await schedule(f);
      expect(await statuses(f, f.tasks)).toEqual(
        Array.from({ length: 5 }, () => "in_progress"),
      );
      const owners = await f.t.run(async (ctx) =>
        (await ctx.db.query("sessions").collect()).map((s) => s.owner),
      );
      expect(owners).toHaveLength(5);
      expect(owners.every((owner) => owner.kind === "task")).toBe(true);

      await schedule(f);
      const again = await f.t.run(async (ctx) =>
        (await ctx.db.query("sessions").collect()).length,
      );
      expect(again).toBe(5);
    },
    TIMEOUT_MS,
  );

  test(
    "a task's chat starts on Sonnet and the creator's account, not Eva's model",
    async () => {
      const f = await fixture(1);
      const accountId = await f.t.run(async (ctx) => {
        const accountId = await ctx.db.insert("userProviderAccounts", {
          userId: f.userId,
          provider: "claude",
          label: "Project account",
          credentials: [],
          createdAt: 0,
          updatedAt: 0,
        });
        const project = await ctx.db.get(f.projectId);
        if (!project) throw new Error("no project");
        await ensureWorkSession(
          ctx,
          { kind: "project", project },
          { lastModel: "claude:opus", providerAccountId: accountId },
        );
        return accountId;
      });
      await schedule(f);
      const task = await taskDoc(f, f.tasks[0]);
      expect(task.status).toBe("in_progress");
      const chat = await f.t.run(
        async (ctx) => (await findWorkChat(ctx.db, { kind: "task", task }))?.chat,
      );
      expect(chat?.lastModel).toBe("claude:sonnet");
      expect(chat?.providerAccountId).toBe(accountId);
    },
    TIMEOUT_MS,
  );
});

describe("who starts project tasks", () => {
  test(
    "the coordinator's tasks are approved and the scheduler runs at once; a person's goes to the coordinator",
    async () => {
      const f = await fixture(0);
      const created = await f.t.mutation(
        internal._projects.batches.createTasksFromCoordinator,
        {
          projectId: f.projectId,
          userId: f.userId,
          tasks: [{ title: "API" }, { title: "UI" }],
        },
      );
      const coordinatorTasks = await Promise.all(
        created.taskIds.map((id) => taskDoc(f, id)),
      );
      expect(coordinatorTasks.every((task) => task.approvedAt !== undefined)).toBe(true);
      const scheduled = await f.t.run((ctx) =>
        ctx.db.system.query("_scheduled_functions").collect(),
      );
      expect(scheduled.map((job) => job.name)).toContain(
        "buildWorkflow:scheduleReadyTasks",
      );
      await schedule(f);
      expect(await statuses(f, created.taskIds)).toEqual([
        "in_progress",
        "in_progress",
      ]);

      const { taskId: personTaskId } = await f.asUser.mutation(api.agentTasks.submitNewWork, {
        submit: { kind: "save" } as const,
        repoId: f.repoId,
        projectId: f.projectId,
        prompt: "The button is hard to find",
      });
      await schedule(f);
      expect((await taskDoc(f, personTaskId)).status).toBe("todo");
      await f.t.mutation(internal.buildWorkflow.startTaskAsCoordinator, {
        projectId: f.projectId,
        taskId: personTaskId,
      });
      expect((await taskDoc(f, personTaskId)).status).toBe("in_progress");
    },
    TIMEOUT_MS,
  );

  test(
    "a scheduled task waits in its own batch, starts when it fires and wakes the coordinator",
    async () => {
      const f = await fixture(0);
      const startAt = Date.now() + 86_400_000;
      await expect(
        f.t.mutation(internal._projects.batches.createTasksFromCoordinator, {
          projectId: f.projectId,
          userId: f.userId,
          tasks: [{ title: "Past", startAt: Date.now() - 1 }],
        }),
      ).rejects.toThrow("is not in the future");
      const created = await f.t.mutation(
        internal._projects.batches.createTasksFromCoordinator,
        {
          projectId: f.projectId,
          userId: f.userId,
          tasks: [{ title: "Now" }, { title: "Later", startAt }],
        },
      );
      const [nowId, laterId] = created.taskIds;
      const batches = await f.t.run((ctx) =>
        ctx.db.query("projectTaskBatches").collect(),
      );
      expect(batches.map((batch) => batch.taskIds)).toHaveLength(2);
      expect(batches.map((batch) => batch.taskIds)).toEqual(
        expect.arrayContaining([[nowId], [laterId]]),
      );
      await schedule(f);
      expect(await statuses(f, [nowId, laterId])).toEqual(["in_progress", "todo"]);
      expect((await factsOf(f, laterId)).runPending).toBe(false);

      const due = Date.now() - 1;
      await f.t.run(async (ctx) => {
        const task = await ctx.db.get(laterId);
        if (task?.run?.state !== "scheduled") throw new Error("not scheduled");
        await ctx.db.patch(laterId, { run: { ...task.run, at: due } });
      });
      await f.t.mutation(internal.taskWorkflow.executeScheduledTask, {
        taskId: laterId,
        scheduledAt: due,
      });
      expect((await taskDoc(f, laterId)).status).toBe("in_progress");
      const wakes = await f.t.run((ctx) =>
        ctx.db.query("projectCoordinatorWakes").collect(),
      );
      expect(
        wakes.filter((row) => row.reason === "scheduled_start").map((row) => row.text),
      ).toEqual(['Scheduled task #2 "Later" started.']);
    },
    TIMEOUT_MS,
  );

  test(
    "marking the project Done cancels its scheduled tasks",
    async () => {
      const f = await fixture(0);
      const { taskIds } = await f.t.mutation(
        internal._projects.batches.createTasksFromCoordinator,
        {
          projectId: f.projectId,
          userId: f.userId,
          tasks: [{ title: "Later", startAt: Date.now() + 86_400_000 }],
        },
      );
      expect(
        await f.asUser.query(api.projects.listScheduledTasks, { projectId: f.projectId }),
      ).toHaveLength(1);
      await f.asUser.mutation(api.projects.setCompleted, {
        id: f.projectId,
        completed: true,
      });
      const task = await taskDoc(f, taskIds[0]);
      expect(task.status).toBe("cancelled");
      expect(task.run).toBeUndefined();
      expect(
        await f.asUser.query(api.projects.listScheduledTasks, { projectId: f.projectId }),
      ).toEqual([]);
    },
    TIMEOUT_MS,
  );

  test(
    "the coordinator cannot create a task in a repo the user has no access to",
    async () => {
      const f = await fixture(0);
      await expect(
        f.t.mutation(internal._projects.batches.createTasksFromCoordinator, {
          projectId: f.projectId,
          userId: f.userId,
          tasks: [{ title: "Home" }, { title: "Elsewhere", repoId: f.lockedRepoId }],
        }),
      ).rejects.toThrow("has no access to its repository");
      const tasks = await f.t.run((ctx) => ctx.db.query("agentTasks").collect());
      expect(tasks).toEqual([]);
    },
    TIMEOUT_MS,
  );

  test(
    "the coordinator may create a task in another repo the user can access",
    async () => {
      const f = await fixture(0);
      const { taskIds } = await f.t.mutation(
        internal._projects.batches.createTasksFromCoordinator,
        {
          projectId: f.projectId,
          userId: f.userId,
          tasks: [{ title: "Home" }, { title: "Elsewhere", repoId: f.outsideRepoId }],
        },
      );
      const repos = await Promise.all(
        taskIds.map(async (id) => (await taskDoc(f, id)).repoId),
      );
      expect(repos).toEqual([f.repoId, f.outsideRepoId]);
    },
    TIMEOUT_MS,
  );
});

describe("the coordinator's retry and wake-ups", () => {
  test(
    "a first failure wakes the coordinator, which may retry once; a second failure needs a person",
    async () => {
      const f = await fixture(1);
      const [taskId] = f.tasks;
      const runId = await failLatestRun(f, taskId);
      await schedule(f);
      expect(projectTaskNeedsYou(await factsOf(f, taskId))).toBeUndefined();
      const wakes = await f.t.run((ctx) =>
        ctx.db.query("projectCoordinatorWakes").collect(),
      );
      expect(wakes.map((wake) => [wake.reason, wake.key])).toEqual([
        ["turn_end", `turn_end:${runId}`],
        ["failed", `failed:${runId}`],
      ]);

      await f.t.mutation(internal.buildWorkflow.retryFailedTaskAsCoordinator, {
        projectId: f.projectId,
        taskId,
        note: "Fix the flaky test first.",
      });
      const retried = await taskDoc(f, taskId);
      expect(retried.status).toBe("in_progress");
      expect(retried.coordinatorRetries).toBe(1);

      await failLatestRun(f, taskId);
      await schedule(f);
      expect(projectTaskNeedsYou(await factsOf(f, taskId))).toBe("failed");
      const after = await f.t.run((ctx) =>
        ctx.db.query("projectCoordinatorWakes").collect(),
      );
      expect(after.filter((wake) => wake.reason === "failed")).toHaveLength(1);
      await expect(
        f.t.mutation(internal.buildWorkflow.retryFailedTaskAsCoordinator, {
          projectId: f.projectId,
          taskId,
          note: "Again.",
        }),
      ).rejects.toThrow("already retried");
    },
    TIMEOUT_MS,
  );

  test(
    "a coordinator message that stalls is a failed run the coordinator may retry",
    async () => {
      const f = await fixture(1);
      const [taskId] = f.tasks;
      const chatId = await f.t.run(async (ctx) => {
        const task = await ctx.db.get(taskId);
        if (!task) throw new Error("task missing");
        const { mainChat } = await ensureWorkSession(ctx, { kind: "task", task });
        await ctx.db.patch(taskId, { status: "in_progress" });
        return mainChat._id;
      });
      await f.t.mutation(internal._sessions.execution.sendFromMcp, {
        clerkUserId: CLERK_ID,
        chatId,
        message: "Also drop the muted preview text.",
        model: "claude:opus",
        sentViaOrchestrator: true,
        coordinatorTask: { projectId: f.projectId, taskId },
      });
      const turnId = await f.t.run(async (ctx) => {
        const queued = await ctx.db
          .query("queuedMessages")
          .withIndex("by_parent_and_order", (q) => q.eq("parentId", chatId))
          .unique();
        if (!queued) throw new Error("message not queued");
        await ctx.db.delete(queued._id);
        const chat = await ctx.db.get(chatId);
        if (!chat) throw new Error("chat missing");
        const opened = await openSessionChatTurn(ctx, {
          chatId,
          sessionId: chat.sessionId,
          streamingEntityId: String(chatId),
          model: "claude:opus",
          repoId: f.repoId,
          taskRun: queued.taskRun,
        });
        const turn = await ctx.db.get(opened);
        if (!turn) throw new Error("turn missing");
        await closeTurn(ctx, turn, "error", { error: STALL_ALERT_TEXT });
        return opened;
      });
      await schedule(f);

      expect((await factsOf(f, taskId)).halted).toBe("failed");
      const wakes = await f.t.run((ctx) =>
        ctx.db.query("projectCoordinatorWakes").collect(),
      );
      const turnEnd = wakes.find((wake) => wake.key === `turn_end:${turnId}`);
      expect(turnEnd?.text).toContain(`stalled. Error: ${STALL_ALERT_TEXT}`);
      expect(turnEnd?.text).not.toContain("Last reply: (none)");

      await f.t.mutation(internal.buildWorkflow.retryFailedTaskAsCoordinator, {
        projectId: f.projectId,
        taskId,
        note: "Type-check one package at a time.",
      });
      expect((await taskDoc(f, taskId)).coordinatorRetries).toBe(1);
    },
    TIMEOUT_MS,
  );

  test(
    "a batch whose tasks all ended wakes the coordinator once",
    async () => {
      const f = await fixture(2);
      const batchId = await f.t.run((ctx) =>
        ctx.db.insert("projectTaskBatches", {
          projectId: f.projectId,
          taskIds: f.tasks,
          createdAt: 0,
        }),
      );
      await schedule(f);
      await finishTask(f, f.tasks[0], "merged");
      await schedule(f);
      const batchWakes = async () =>
        (await f.t.run((ctx) => ctx.db.query("projectCoordinatorWakes").collect()))
          .filter((wake) => wake.reason === "batch_done")
          .map((wake) => wake.key);
      expect(await batchWakes()).toEqual([]);

      await finishTask(f, f.tasks[1], "merged");
      await schedule(f);
      await schedule(f);
      expect(await batchWakes()).toEqual([`batch:${batchId}`]);
    },
    TIMEOUT_MS,
  );
});

describe("the project's rows across repos", () => {
  test(
    "a task in a repo the reader cannot open is a locked row",
    async () => {
      const f = await fixture(1);
      const lockedTaskId = await f.t.run((ctx) =>
        ctx.db.insert("agentTasks", {
          repoId: f.lockedRepoId,
          projectId: f.projectId,
          title: "Secret",
          taskNumber: 2,
          status: "todo",
          approvedAt: 1,
          numId: 1,
          createdAt: 0,
          updatedAt: 0,
          createdBy: f.otherUserId,
        }),
      );
      const rows = await f.t.query(internal.mcp.projectQueries.projectTaskTable, {
        projectId: f.projectId,
        userId: f.userId,
      });
      expect(rows).toEqual([
        expect.objectContaining({ locked: false, taskId: f.tasks[0], title: "Task 1" }),
        { locked: true, taskId: lockedTaskId },
      ]);
    },
    TIMEOUT_MS,
  );

  test(
    "the project's docs, artifacts and log roll up its child tasks' rows the reader can open",
    async () => {
      const f = await fixture(1);
      const [childId] = f.tasks;
      await f.t.run(async (ctx) => {
        const lockedTaskId = await ctx.db.insert("agentTasks", {
          repoId: f.lockedRepoId,
          projectId: f.projectId,
          title: "Secret",
          taskNumber: 2,
          status: "todo",
          numId: 1,
          createdAt: 0,
          updatedAt: 0,
          createdBy: f.otherUserId,
        });
        const sources: Array<
          [string, Pick<Doc<"docs">, "sourceKind" | "sourceProjectId" | "sourceTaskId">]
        > = [
          ["project", { sourceKind: "project", sourceProjectId: f.projectId }],
          ["child", { sourceKind: "task", sourceTaskId: childId }],
          ["locked", { sourceKind: "task", sourceTaskId: lockedTaskId }],
        ];
        const teamId = await ctx.db.insert("teams", {
          name: "Team",
          createdBy: f.userId,
          createdAt: 0,
        });
        await ctx.db.insert("teamMembers", {
          teamId,
          userId: f.userId,
          role: "owner",
          joinedAt: 0,
        });
        const htmlStorageId = await ctx.storage.store(new Blob(["<p>hi</p>"]));
        for (const [name, source] of sources) {
          await ctx.db.insert("docs", {
            repoId: f.repoId,
            title: `${name} doc`,
            content: "",
            createdBy: f.userId,
            createdAt: 0,
            updatedAt: 0,
            ...source,
          });
          await ctx.db.insert("chatLogEntries", {
            repoId: f.repoId,
            kind: "decision",
            author: "agent",
            title: `${name} entry`,
            createdAt: 0,
            ...source,
          });
          await ctx.db.insert("artifacts", {
            name: `${name} artifact`,
            boundTeamId: teamId,
            declaredTools: [],
            htmlStorageId,
            uploadedBy: f.userId,
            createdAt: 0,
            ...source,
          });
        }
      });
      const source: { kind: "project"; projectId: Id<"projects"> } = {
        kind: "project",
        projectId: f.projectId,
      };
      const [docs, log, artifacts] = await Promise.all([
        f.asUser.query(api.docs.listForSource, { source }),
        f.asUser.query(api.chatLog.listForSource, { source }),
        f.asUser.query(api.artifacts.listForSource, { source }),
      ]);
      expect(docs.map((row) => row.title).sort()).toEqual(["child doc", "project doc"]);
      expect(log.map((row) => row.title).sort()).toEqual(["child entry", "project entry"]);
      expect(artifacts.map((row) => row.name).sort()).toEqual([
        "child artifact",
        "project artifact",
      ]);
    },
    TIMEOUT_MS,
  );
});

describe("archiving project work", () => {
  test(
    "the coordinator may archive an idle task, not a running one or one with an open PR",
    async () => {
      const f = await fixture(3);
      const [idle, running, withPr] = f.tasks;
      await f.t.run(async (ctx) => {
        await ctx.db.patch(idle, { status: "in_progress" });
        await ctx.db.patch(withPr, { status: "code_review" });
      });
      const check = (taskId: Id<"agentTasks">) =>
        f.t.query(internal.mcp.projectQueries.assertCoordinatorMayArchiveTask, {
          projectId: f.projectId,
          taskId,
        });
      await expect(check(idle)).resolves.toBeNull();

      await f.asUser.mutation(api.agentTasks.startExecution, { id: running });
      await expect(check(running)).rejects.toThrow("is running");

      const prId = await f.t.run((ctx) =>
        ctx.db.insert("pullRequests", {
          repoId: f.repoId,
          prUrl: "https://github.com/acme/app/pull/7",
          prNumber: 7,
          headBranch: "eva/task-with-pr",
          state: "open",
          primary: true,
          origin: "eva",
          owner: { kind: "task", taskId: withPr },
          createdAt: 0,
          updatedAt: 0,
        }),
      );
      await expect(check(withPr)).rejects.toThrow("open PR #7");
      await f.t.run((ctx) => ctx.db.patch(prId, { state: "merged" }));
      await expect(check(withPr)).resolves.toBeNull();
    },
    TIMEOUT_MS,
  );

  test(
    "a project archive is refused while a task runs; otherwise its tasks stay in it",
    async () => {
      const f = await fixture(2);
      await schedule(f);
      await expect(
        f.asUser.mutation(api.projects.archive, { id: f.projectId }),
      ).rejects.toThrow("is running");
      expect((await f.t.run((ctx) => ctx.db.get(f.projectId)))?.archivedAt).toBeUndefined();

      await finishTask(f, f.tasks[0], "open");
      await finishTask(f, f.tasks[1], "merged");
      const before = await Promise.all(f.tasks.map((id) => taskDoc(f, id)));
      await f.asUser.mutation(api.projects.archive, { id: f.projectId });
      expect((await f.t.run((ctx) => ctx.db.get(f.projectId)))?.archivedAt).toBeDefined();
      expect(
        (await f.asUser.query(api.projects.list, { repoId: f.repoId })).map((p) => p._id),
      ).not.toContain(f.projectId);
      expect(
        (await f.asUser.query(api.projects.listArchived, { repoId: f.repoId })).map((p) => p._id),
      ).toEqual([f.projectId]);
      for (const [index, id] of f.tasks.entries()) {
        const task = await taskDoc(f, id);
        expect(task.projectId).toBe(f.projectId);
        expect(task.taskNumber).toBe(before[index]?.taskNumber);
        expect(task.archivedAt).toBeUndefined();
      }
      await f.asUser.mutation(api.projects.unarchive, { id: f.projectId });
      expect((await f.t.run((ctx) => ctx.db.get(f.projectId)))?.archivedAt).toBeUndefined();
      expect(
        (await f.asUser.query(api.agentTasks.listByProject, { projectId: f.projectId })).map((t) => t._id),
      ).toEqual(f.tasks);
      const owners = await f.t.run(async (ctx) =>
        (await ctx.db.query("sessions").collect()).map((s) => s.owner),
      );
      expect(owners).toEqual(
        expect.arrayContaining(f.tasks.map((taskId) => ({ kind: "task", taskId }))),
      );
    },
    TIMEOUT_MS,
  );
});

test(
  "a coordinator's sandbox is 2 vCPU and runs no dev server or background commands; a task's runs them",
  async () => {
    const f = await fixture(1);
    expect(
      sessionSandboxProfile({ kind: "project", projectId: f.projectId }),
    ).toEqual({
      vcpus: COORDINATOR_VCPUS,
      runsServices: false,
      ports: [8080, 6080],
      holdsRepo: true,
    });
    expect(COORDINATOR_VCPUS).toBe(2);
    expect(sessionSandboxProfile({ kind: "task", taskId: f.tasks[0] })).toEqual({
      vcpus: undefined,
      runsServices: true,
      ports: undefined,
      holdsRepo: true,
    });
  },
  TIMEOUT_MS,
);

describe("people's tasks go to the coordinator", () => {
  const personTask = async (f: Fixture, title: string) =>
    (
      await f.asUser.mutation(api.agentTasks.submitNewWork, {
        submit: { kind: "save" } as const,
        repoId: f.repoId,
        projectId: f.projectId,
        prompt: title,
      })
    ).taskId;

  const wakes = (f: Fixture) =>
    f.t.run((ctx) => ctx.db.query("projectCoordinatorWakes").collect());

  test(
    "a person's task is approved and handed at once, with one wake-up, and starts nothing",
    async () => {
      const f = await fixture(0);
      const a = await personTask(f, "Promo box is hard to find");
      await schedule(f);
      expect(await statuses(f, [a])).toEqual(["todo"]);
      const handed = await taskDoc(f, a);
      expect(handed.approvedAt).toBeDefined();
      expect(handed.handedToCoordinatorAt).toBeDefined();
      const facts = await factsOf(f, a);
      expect(facts.withCoordinator).toBe(true);
      expect(projectTaskDisplayStatus(facts)).toBe("idle");
      expect(projectTaskNeedsYou(facts)).toBeUndefined();
      const rows = await wakes(f);
      expect(rows.map((row) => row.reason)).toEqual(["triage"]);
      expect(rows[0]?.text).toContain("Promo box is hard to find");

      await personTask(f, "Rename Basket to Cart");
      expect(await wakes(f)).toHaveLength(2);
    },
    TIMEOUT_MS,
  );

  test(
    "the migration hands old Triage tasks over with one wake-up per project, once",
    async () => {
      const f = await fixture(0);
      const old = (title: string, projectId: Id<"projects">) =>
        f.t.run((ctx) =>
          ctx.db.insert("agentTasks", {
            repoId: f.repoId,
            projectId,
            title,
            status: "todo",
            numId: 100,
            createdAt: 0,
            updatedAt: 0,
            createdBy: f.userId,
          }),
        );
      const otherProject = await f.t.run((ctx) =>
        ctx.db.insert("projects", {
          repoId: f.repoId,
          userId: f.userId,
          title: "Other",
          rawInput: "Other",
          numId: 2,
        }),
      );
      const a = await old("Old ask A", f.projectId);
      const b = await old("Old ask B", f.projectId);
      const c = await old("Old ask C", otherProject);
      const migrate = () =>
        f.t.run(async (ctx) => {
          const projects = await ctx.db.query("projects").collect();
          for (const project of projects) {
            await handProjectTriageToEva(ctx, project);
          }
        });
      await migrate();
      for (const id of [a, b, c]) {
        const task = await taskDoc(f, id);
        expect(task.approvedAt).toBeDefined();
        expect(task.handedToCoordinatorAt).toBeDefined();
      }
      const rows = await wakes(f);
      expect(rows.map((row) => String(row.projectId)).sort()).toEqual(
        [String(f.projectId), String(otherProject)].sort(),
      );
      expect(rows.find((row) => row.projectId === f.projectId)?.text).toContain(
        "Old ask B",
      );

      await migrate();
      await f.t.run((ctx) =>
        ctx.db.patch(a, { approvedAt: undefined, handedToCoordinatorAt: undefined }),
      );
      await migrate();
      expect(await wakes(f)).toHaveLength(2);
    },
    TIMEOUT_MS,
  );

  test(
    "merge_task_into closes the item as added to an open task, and refuses bad targets",
    async () => {
      const f = await fixture(1);
      const open = f.tasks[0];
      if (open === undefined) throw new Error("fixture task missing");
      const item = await personTask(f, "Copy fix");
      const other = await personTask(f, "Another fix");
      const merge = (taskId: Id<"agentTasks">, intoTaskId: Id<"agentTasks">) =>
        f.t.mutation(internal.buildWorkflow.mergeTaskIntoAsCoordinator, {
          projectId: f.projectId,
          taskId,
          intoTaskId,
        });

      await expect(merge(item, item)).rejects.toThrow("into itself");
      await f.t.run((ctx) => ctx.db.patch(open, { status: "done" }));
      await expect(merge(item, open)).rejects.toThrow("finished");
      await f.t.run((ctx) => ctx.db.patch(open, { status: "in_progress" }));

      expect(await merge(item, open)).toEqual({ intoTaskNumber: 1 });
      const merged = await taskDoc(f, item);
      expect(merged.status).toBe("cancelled");
      expect(merged.mergedIntoTaskId).toBe(open);
      expect(merged.handedToCoordinatorAt).toBeUndefined();
      await expect(merge(item, open)).rejects.toThrow("not started");
      await expect(merge(other, item)).rejects.toThrow("finished");
    },
    TIMEOUT_MS,
  );

  test(
    "the coordinator's tools refuse a task of another project",
    async () => {
      const f = await fixture(0);
      const otherProject = await f.t.run((ctx) =>
        ctx.db.insert("projects", {
          repoId: f.repoId,
          userId: f.userId,
          title: "Other",
          rawInput: "Other",
          numId: 2,
        }),
      );
      const item = await personTask(f, "Copy fix");
      await expect(
        f.t.mutation(internal.buildWorkflow.startTaskAsCoordinator, {
          projectId: otherProject,
          taskId: item,
        }),
      ).rejects.toThrow("not part of this project");
    },
    TIMEOUT_MS,
  );
});

test("large project lists show turns on settled tasks and omit idle sandbox state", async () => {
  const f = await fixture(55);
  const active = f.tasks[0];
  await f.t.run(async ctx => {
    await Promise.all(f.tasks.map(id => ctx.db.patch(id, { status: "done" })));
    const task = await ctx.db.get(active);
    if (!task) throw new Error("Missing task");
    const { session, mainChat } = await ensureWorkSession(ctx, { kind: "task", task });
    await ctx.db.patch(session._id, { status: "active" });
    await ctx.db.insert("turns", {
      repoId: f.repoId, sessionId: session._id, entityId: mainChat._id,
      streamingEntityId: String(mainChat._id), state: "staged", open: true, turnStartedAt: 1,
      leaseExpiresAt: 100, leaseGeneration: 0, model: "claude:opus",
    });
  });
  const rows = await f.asUser.query(api.agentTasks.listByProject, { projectId: f.projectId });
  expect(rows.filter(row => row.facts?.turnOpen).map(row => row._id)).toEqual([active]);
  expect(rows.filter(row => row.isExecuting).map(row => row._id)).toEqual([active]);
  expect(rows.filter(row => row.sandboxStatus === "active").map(row => row._id)).toEqual([active]);
}, 30000);
