import { convexTest } from "convex-test";
import workflow from "@convex-dev/workflow/test";
import { afterEach, beforeEach, describe, expect, test, vi } from "bun:test";
import { api, internal } from "../convex/_generated/api";
import type { Id } from "../convex/_generated/dataModel";
import type { MutationCtx } from "../convex/_generated/server";
import schema from "../convex/schema";
import { DEFAULT_AI_MODEL } from "../convex/validators";
import { requestCoordinatorWake } from "../convex/_projects/coordinatorWake";
import { loadProjectTaskRows } from "../convex/_projects/taskTable";
import { fileTaskReport } from "../convex/_projects/reports";
import { closeTurn, openSessionChatTurn } from "../convex/_chat/turnStore";
import { settleSessionPrs } from "../convex/_agentTasks/settle";
import { workflow as workflowManager } from "../convex/workflowManager";
import { projectTaskNeedsYou } from "@eva/shared/projectStatus";
import { findCoordinatorSession } from "../convex/_sessions/owner";
import { loadWorkSession } from "../convex/_sessions/record";
import { createProjectSession, sessionAndChat } from "./_helpers/projectSessions";
import {
  projectCallerOf,
  projectTargetRefusal,
  projectToolAccess,
  resolveNewSessionProject,
  type ProjectCaller,
  type ProjectTargetFacts,
} from "../convex/mcp/projectScope";
import { routineOwnerOf } from "../convex/mcp/routineTools";
import { modules } from "./_helpers/convexModules";

const TIMEOUT_MS = 30_000;
const CLERK_ID = "clerk|project-coordinator";

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["setTimeout"] });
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
    const insertTask = (title: string) =>
      createProjectSession(ctx, {
        repoId,
        projectId,
        title,
        workStatus: "in_progress",
        approvedAt: 1,
        createdBy: userId,
      });
    const a = await insertTask("A");
    const b = await insertTask("B");
    return { userId, repoId, projectId, a, b };
  });
  return { t, asUser: t.withIdentity({ subject: CLERK_ID }), ...ids };
}

type Fixture = Awaited<ReturnType<typeof fixture>>;

const ask = (f: Fixture, sessionId: Id<"sessions">, text: string) =>
  f.t.mutation(internal._projects.reports.fileReportFromTask, {
    sessionId,
    kind: "ask",
    text,
  });

const reports = (f: Fixture) =>
  f.asUser.query(api.projects.listTaskReports, { projectId: f.projectId });

test("live and archived task lists follow the same task across deletion and restoration", async () => {
  const f = await fixture();
  const list = async (archived: boolean) =>
    (await f.asUser.query(api.sessions.listByProject, { projectId: f.projectId, archived })).map(task => task._id);
  await f.t.run(({ db }) => db.patch(f.a, { deletedAt: 123 }));
  expect(await list(false)).toEqual([f.b]);
  expect(await list(true)).toEqual([f.a]);
  await f.t.run(({ db }) => db.patch(f.a, { deletedAt: undefined }));
  expect(new Set(await list(false))).toEqual(new Set([f.a, f.b]));
  expect(await list(true)).toEqual([]);
}, TIMEOUT_MS);

test("reports follow current task visibility and project membership", async () => {
  const f = await fixture();
  const other = await f.t.run(async ({ db }) => {
    const other = await db.insert("users", { clerkId: "other" });
    for (const sessionId of [f.a, f.b, f.a]) {
      await db.insert("projectTaskReports", {
        projectId: f.projectId, sessionId, kind: "ask", state: "open", text: "Question", createdAt: 10,
      });
    }
    return other;
  });
  expect((await reports(f)).map(row => row.sessionId)).toEqual([f.a, f.b, f.a]);
  await f.t.run(async ({ db }) => {
    await db.patch(f.b, { deletedAt: 20 });
    await db.patch(f.a, { workStatus: "draft", createdBy: other });
  });
  expect(await reports(f)).toEqual([]);
  await f.t.run(({ db }) => db.patch(f.a, { workStatus: "in_progress", projectId: undefined }));
  expect(await reports(f)).toEqual([]);
}, TIMEOUT_MS);

const wakes = (f: Fixture) =>
  f.t.run((ctx) =>
    ctx.db
      .query("projectCoordinatorWakes")
      .withIndex("by_project_and_key", (q) => q.eq("projectId", f.projectId))
      .collect(),
  );

const factsOf = async (f: Fixture, taskId: Id<"sessions">) => {
  const rows = await f.asUser.query(api.sessions.listByProject, {
    projectId: f.projectId,
  });
  return rows.find((row) => row._id === taskId)?.facts;
};

test("the task table shows the newest reply with text, not an alert or a blank row", async () => {
  const f = await fixture();
  const rows = await f.t.run(async (ctx) => {
    const { mainChat } = await sessionAndChat(ctx, f.a);
    await ctx.db.patch(f.a, { prState: "open" });
    const add = (content: string, isSystemAlert?: boolean) =>
      ctx.db.insert("messages", {
        parentId: mainChat._id,
        role: "assistant",
        content,
        timestamp: 1,
        isSystemAlert,
      });
    await add("Old reply");
    await add(" Newest reply ");
    await add("Handed off", true);
    await add("");
    const project = await ctx.db.get(f.projectId);
    if (!project) throw new Error("project missing");
    return await loadProjectTaskRows(ctx.db, project, undefined);
  });
  const row = rows.find((entry) => entry.sessionId === f.a);
  expect(row?.locked === false ? row.latestReply : null).toBe("Newest reply");
}, TIMEOUT_MS);

describe("a child task's ask", () => {
  test(
    "wakes the coordinator at once, allows one open ask, and waits for the coordinator, then a person",
    async () => {
      const f = await fixture();
      await ask(f, f.a, "Which API version?");
      await expect(ask(f, f.a, "And another?")).rejects.toThrow(
        /already has an open question/,
      );
      const [wake] = await wakes(f);
      expect(wake?.reason).toBe("ask");
      expect(wake?.text).toContain("Which API version?");

      const waiting = await factsOf(f, f.a);
      expect(waiting?.status).toBe("in_progress");
      expect(waiting?.openAsk).toBe("coordinator");

      await f.t.run(async (ctx) => {
        const coordinator = await findCoordinatorSession(ctx.db, f.projectId);
        if (!coordinator) throw new Error("coordinator session missing");
        await ctx.db.patch(coordinator._id, {
          status: "closed",
          lastTurnFinishedAt: Date.now() + 1_000,
        });
      });
      expect((await factsOf(f, f.a))?.openAsk).toBe("person");
    },
    TIMEOUT_MS,
  );

  test(
    "the first answer wins: a person's answer closes the ask and a late coordinator answer is refused",
    async () => {
      const f = await fixture();
      await ask(f, f.a, "Which API version?");
      const chatId = await f.t.run(
        async (ctx) => (await sessionAndChat(ctx, f.a)).mainChat._id,
      );
      await f.asUser.mutation(api.chats.send, {
        timeZone: "UTC",
        target: chatId,
        message: "Use v2.",
      });
      const [answered] = await reports(f);
      expect(answered?.state).toBe("answered");
      expect(answered?.answeredBy).toBe(f.userId);
      const { queued, userRows } = await f.t.run(async (ctx) => ({
        queued: await ctx.db
          .query("queuedMessages")
          .withIndex("by_parent_and_order", (q) => q.eq("parentId", chatId))
          .collect(),
        userRows: (
          await ctx.db
            .query("messages")
            .withIndex("by_parent", (q) => q.eq("parentId", chatId))
            .collect()
        ).filter((row) => row.role === "user"),
      }));
      expect(queued.map((row) => [row.displayContent, row.taskRun])).toEqual([
        ["Use v2.", { mode: "implementation" }],
      ]);
      expect(queued[0]?.content).toContain("The answer from a person:\nUse v2.");
      expect(userRows).toEqual([]);

      const outcome = await f.t.mutation(
        internal._projects.reports.answerAskAsCoordinator,
        {
          sessionId: f.a,
          projectId: f.projectId,
          userId: f.userId,
          message: "Use v1.",
        },
      );
      expect(outcome).toBe("answered_by_person");
    },
    TIMEOUT_MS,
  );

  test(
    "the coordinator's answer closes the ask; a later message is a plain message",
    async () => {
      const f = await fixture();
      await ask(f, f.b, "May I rename the table?");
      const first = await f.t.mutation(
        internal._projects.reports.answerAskAsCoordinator,
        { sessionId: f.b, projectId: f.projectId, userId: f.userId, message: "Yes." },
      );
      expect(first).toBe("answered");
      const [answered] = await reports(f);
      expect(answered?.answeredBy).toBe("coordinator");
      const again = await f.t.mutation(
        internal._projects.reports.answerAskAsCoordinator,
        { sessionId: f.b, projectId: f.projectId, userId: f.userId, message: "Also…" },
      );
      expect(again).toBe("none");
      const otherProject = await f.t.run((ctx) =>
        ctx.db.insert("projects", {
          repoId: f.repoId,
          userId: f.userId,
          title: "Other",
          rawInput: "Other",
          numId: 2,
        }),
      );
      await expect(
        f.t.mutation(internal._projects.reports.answerAskAsCoordinator, {
          sessionId: f.b,
          projectId: otherProject,
          userId: f.userId,
          message: "No.",
        }),
      ).rejects.toThrow(/not part of this project/);
    },
    TIMEOUT_MS,
  );

  test(
    "marking the task Done closes its open ask; a report does not wake the coordinator",
    async () => {
      const f = await fixture();
      await f.t.run(async (ctx) => {
        const session = await loadWorkSession(ctx.db, f.b);
        if (!session) throw new Error("session missing");
        await fileTaskReport(ctx, { session, kind: "report", text: "API changed" });
      });
      expect(await wakes(f)).toEqual([]);
      await ask(f, f.a, "Blocked on auth");
      await f.asUser.mutation(api.sessions.updateStatus, {
        id: f.a,
        status: "done",
      });
      const rows = await reports(f);
      expect(rows.find((row) => row.sessionId === f.a)?.state).toBe("closed");
    },
    TIMEOUT_MS,
  );
});

describe("a run that ended on its ask", () => {
  test(
    "waits, not failed, with no failure wake-up; a stop then halts it as stopped",
    async () => {
      const f = await fixture();
      await f.t.run(async (ctx) => {
        await ctx.db.patch(f.a, { workStatus: "in_progress" });
      });
      const turn = await f.t.run(async (ctx) => {
        const { session, mainChat: chat } = await sessionAndChat(ctx, f.a);
        const turnId = await openSessionChatTurn(ctx, {
          chatId: chat._id,
          sessionId: session._id,
          streamingEntityId: String(chat._id),
          model: DEFAULT_AI_MODEL,
          repoId: f.repoId,
          taskRun: { mode: "implementation" },
        });
        return await ctx.db.get(turnId);
      });
      if (!turn) throw new Error("turn missing");
      await ask(f, f.a, "Which API version?");
      await f.t.run((ctx) => closeTurn(ctx, turn, "done"));

      const waiting = await factsOf(f, f.a);
      if (!waiting) throw new Error("facts missing");
      expect(waiting.status).toBe("in_progress");
      expect(waiting.halted).toBeUndefined();
      expect(waiting.openAsk).toBe("coordinator");
      expect(projectTaskNeedsYou(waiting)).toBeUndefined();
      expect((await wakes(f)).map((wake) => wake.reason)).toEqual(["ask"]);

      await f.asUser.mutation(api.chats.stop, { target: f.a });
      const stopped = await factsOf(f, f.a);
      expect(stopped?.status).toBe("todo");
      expect(stopped?.halted).toBe("cancelled");
      expect(stopped?.openAsk).toBeUndefined();
      await f.t.mutation(internal.buildWorkflow.scheduleReadyTasks, {
        projectId: f.projectId,
      });
      const restarted = await f.t.run((ctx) =>
        ctx.db.query("queuedMessages").collect(),
      );
      expect(restarted.filter((row) => row.taskRun !== undefined)).toEqual([]);
    },
    TIMEOUT_MS,
  );
});

describe("coordinator wake-ups", () => {
  test(
    "a second request with the same key does nothing, and a second delivery sends nothing",
    async () => {
      const f = await fixture();
      await f.t.run(async (ctx) => {
        for (let i = 0; i < 2; i += 1) {
          await requestCoordinatorWake(ctx, {
            projectId: f.projectId,
            reason: "failed",
            key: "failed:run-1",
            text: "Task #1 failed",
          });
        }
      });
      expect(await wakes(f)).toHaveLength(1);
      await f.t.mutation(internal._projects.coordinatorWakeDelivery.deliverCoordinatorWakes, {
        projectId: f.projectId,
      });
      await f.t.mutation(internal._projects.coordinatorWakeDelivery.deliverCoordinatorWakes, {
        projectId: f.projectId,
      });
      const queued = await f.t.run((ctx) => ctx.db.query("queuedMessages").collect());
      expect(queued).toHaveLength(1);
      expect(queued[0]?.content).toContain("Task #1 failed");
      expect((await wakes(f))[0]?.sentAt).toBeDefined();
    },
    TIMEOUT_MS,
  );

  test(
    "there is no hourly cap: a wake-up after many automatic turns is still sent",
    async () => {
      const f = await fixture();
      await f.t.run(async (ctx) => {
        const now = Date.now();
        for (let i = 0; i < 20; i += 1) {
          await ctx.db.insert("projectCoordinatorWakes", {
            projectId: f.projectId,
            reason: "failed",
            key: `old-${i}`,
            text: "old",
            createdAt: now - 1_000,
            sentAt: now - 1_000 - i,
          });
        }
        await requestCoordinatorWake(ctx, {
          projectId: f.projectId,
          reason: "ask",
          key: "ask:new",
          text: "New question",
        });
      });
      await f.t.mutation(internal._projects.coordinatorWakeDelivery.deliverCoordinatorWakes, {
        projectId: f.projectId,
      });
      const fresh = (await wakes(f)).find((row) => row.key === "ask:new");
      expect(fresh?.sentAt).toBeDefined();
    },
    TIMEOUT_MS,
  );
});

describe("a task's captures", () => {
  test(
    "join the turn's report row, and the turn-end wake waits for them",
    async () => {
      const f = await fixture();
      const { turn, chatId } = await f.t.run(async (ctx) => {
        const { session, mainChat: chat } = await sessionAndChat(ctx, f.a);
        const placeholderMessageId = await ctx.db.insert("messages", {
          parentId: chat._id,
          role: "assistant",
          content: "Done, proof attached.",
          timestamp: Date.now(),
        });
        const turnId = await openSessionChatTurn(ctx, {
          chatId: chat._id,
          sessionId: session._id,
          streamingEntityId: String(chat._id),
          placeholderMessageId,
          model: DEFAULT_AI_MODEL,
          repoId: f.repoId,
        });
        return { turn: await ctx.db.get(turnId), chatId: chat._id };
      });
      if (!turn) throw new Error("turn missing");
      await f.t.mutation(internal._projects.reports.fileReportFromTask, {
        sessionId: f.a,
        kind: "report",
        text: "Fixed the theme.",
      });
      await f.t.run((ctx) => closeTurn(ctx, turn, "done"));
      await ask(f, f.b, "Which API version?");

      const deliver = () =>
        f.t.mutation(
          internal._projects.coordinatorWakeDelivery.deliverCoordinatorWakes,
          { projectId: f.projectId },
        );
      const projectUpdates = () =>
        f.t.run(async (ctx) =>
          (await ctx.db.query("queuedMessages").collect()).filter(
            (row) => row.systemSender?.kind === "projectUpdate",
          ),
        );
      await deliver();
      expect(await projectUpdates()).toEqual([]);

      const storageId = await f.t.run((ctx) =>
        ctx.storage.store(new Blob(["png"], { type: "image/png" })),
      );
      await f.t.mutation(internal.messages.updateLastInternal, {
        parentId: chatId,
        turnId: turn._id,
        mediaStorageIds: [storageId],
        mediaNames: { [storageId]: "theme-dark.png" },
        mediaChapters: { [storageId]: [{ at: 1, title: "The theme is dark" }] },
      });

      const rows = await f.t.run((ctx) =>
        ctx.db
          .query("messages")
          .withIndex("by_coordinator_session", (q) =>
            q.eq("coordinatorLink.sessionId", f.a),
          )
          .collect(),
      );
      expect(
        rows.map((row) => ({
          content: row.content,
          media: row.mediaStorageIds,
          chapters: row.mediaChapters?.[storageId]?.map(({ title }) => title),
        })),
      ).toEqual([
        { content: "Fixed the theme.", media: [storageId], chapters: ["The theme is dark"] },
      ]);

      await deliver();
      const [update] = await projectUpdates();
      expect(update?.content).toContain(
        "Captures (shown in the project chat): theme-dark.png.",
      );
      expect(update?.content).toContain("Which API version?");
    },
    TIMEOUT_MS,
  );
});

describe("a follow-up task from a project task", () => {
  const create = (
    f: Fixture,
    repoId: Id<"githubRepos">,
    extra: { projectId?: string; fromProjectTask?: boolean; run?: boolean },
  ) =>
    f.t.mutation(internal._agentTasks.mutations.createAgentTask, {
      userId: f.userId,
      run: extra.run ?? true,
      repoId,
      description: "Follow up",
      projectId: extra.projectId,
      fromProjectTask: extra.fromProjectTask,
    });

  test(
    "joins the project in its home repo and goes to the coordinator, not to the scheduler",
    async () => {
      const f = await fixture();
      const { sessionId, joinedProject } = await create(f, f.repoId, {
        projectId: f.projectId,
        fromProjectTask: true,
      });
      expect(joinedProject).toBe(true);
      const task = await f.t.run((ctx) => ctx.db.get(sessionId));
      expect(task?.projectId).toBe(f.projectId);
      expect(task?.numId).toBe(3);
      expect(task?.handedToCoordinatorAt).toBeDefined();
      const handed = (await wakes(f)).find((row) => row.reason === "triage");
      expect(handed?.text).toContain(sessionId);
    },
    TIMEOUT_MS,
  );

  test(
    "stays standalone in another repo, which has no project branch",
    async () => {
      const f = await fixture();
      const otherRepoId = await f.t.run((ctx) =>
        ctx.db.insert("githubRepos", {
          owner: "evalucom",
          name: "carepulse-ts",
          installationId: 2,
          connectedBy: f.userId,
        }),
      );
      const { sessionId, joinedProject } = await create(f, otherRepoId, {
        projectId: f.projectId,
        fromProjectTask: true,
      });
      expect(joinedProject).toBe(false);
      const task = await f.t.run((ctx) => ctx.db.get(sessionId));
      expect(task?.projectId).toBeUndefined();
      expect(await wakes(f)).toEqual([]);
    },
    TIMEOUT_MS,
  );

  test(
    "an explicit project outside a project task chat starts through the scheduler",
    async () => {
      const f = await fixture();
      const { sessionId, joinedProject } = await create(f, f.repoId, {
        projectId: f.projectId,
      });
      expect(joinedProject).toBe(true);
      const task = await f.t.run((ctx) => ctx.db.get(sessionId));
      expect(task?.approvedAt).toBeDefined();
      expect(task?.handedToCoordinatorAt).toBeUndefined();
    },
    TIMEOUT_MS,
  );
});

describe("project tool rules", () => {
  const coordinator: ProjectCaller = { role: "coordinator", projectId: "p1" };
  const child: ProjectCaller = { role: "child", projectId: "p1", sessionId: "s1" };

  test("each side gets only its tools", () => {
    const matrix = (caller: ProjectCaller | undefined) =>
      Object.fromEntries(
        [
          "create_sessions_batch",
          "create_and_start_session",
          "stop_agent",
          "update_project_summary",
          "update_project_estimate",
          "retry_session",
          "start_session",
          "merge_session_into",
          "report_to_coordinator",
          "update_plan",
          "send_chat_message",
          "list_agents",
        ].map((name) => [name, projectToolAccess(caller, name).kind]),
      );
    expect(matrix(coordinator)).toEqual({
      create_sessions_batch: "allow",
      create_and_start_session: "hide",
      stop_agent: "allow",
      update_project_summary: "allow",
      update_project_estimate: "allow",
      retry_session: "allow",
      start_session: "allow",
      merge_session_into: "allow",
      report_to_coordinator: "hide",
      update_plan: "hide",
      send_chat_message: "allow",
      list_agents: "allow",
    });
    expect(matrix(child)).toEqual({
      create_sessions_batch: "hide",
      create_and_start_session: "allow",
      stop_agent: "hide",
      update_project_summary: "hide",
      update_project_estimate: "hide",
      retry_session: "hide",
      start_session: "hide",
      merge_session_into: "hide",
      report_to_coordinator: "allow",
      update_plan: "hide",
      send_chat_message: "allow",
      list_agents: "allow",
    });
    expect(matrix(undefined)).toEqual({
      create_sessions_batch: "allow",
      create_and_start_session: "allow",
      stop_agent: "allow",
      update_project_summary: "hide",
      update_project_estimate: "hide",
      retry_session: "hide",
      start_session: "hide",
      merge_session_into: "hide",
      report_to_coordinator: "hide",
      update_plan: "allow",
      send_chat_message: "allow",
      list_agents: "allow",
    });
  });

  test("a new session joins the caller's project by default", () => {
    expect(resolveNewSessionProject(coordinator, {})).toEqual({
      kind: "project",
      projectId: "p1",
      handToCoordinator: false,
    });
    expect(resolveNewSessionProject(coordinator, { projectId: "p2" }).kind).toBe(
      "refused",
    );
    expect(resolveNewSessionProject(child, {})).toEqual({
      kind: "project",
      projectId: "p1",
      handToCoordinator: true,
    });
    expect(resolveNewSessionProject(child, { projectId: "p1" })).toEqual({
      kind: "project",
      projectId: "p1",
      handToCoordinator: true,
    });
    expect(resolveNewSessionProject(undefined, {})).toEqual({ kind: "none" });
    expect(resolveNewSessionProject(undefined, { projectId: "p9" })).toEqual({
      kind: "project",
      projectId: "p9",
      handToCoordinator: false,
    });
  });

  test("standalone opts a project session out of the default", () => {
    expect(resolveNewSessionProject(child, { standalone: true })).toEqual({
      kind: "none",
    });
    expect(
      resolveNewSessionProject(child, { standalone: true, projectId: "p1" }).kind,
    ).toBe("refused");
    expect(resolveNewSessionProject(coordinator, { standalone: true }).kind).toBe(
      "refused",
    );
  });

  test("a child writes only to itself; a coordinator only to its project", () => {
    const sibling: ProjectTargetFacts = {
      kind: "session",
      targetId: "s2",
      projectId: "p1",
    };
    const self: ProjectTargetFacts = { kind: "session", targetId: "s1", projectId: "p1" };
    const project: ProjectTargetFacts = {
      kind: "project",
      targetId: "p1",
      projectId: "p1",
    };
    const elsewhere: ProjectTargetFacts = { kind: "session", targetId: "s1" };
    expect(projectTargetRefusal(child, sibling, "write")).toMatch(/sibling/);
    expect(projectTargetRefusal(child, project, "write")).toMatch(/sibling/);
    expect(projectTargetRefusal(child, self, "write")).toBeNull();
    expect(projectTargetRefusal(child, sibling, "read")).toBeNull();
    expect(projectTargetRefusal(coordinator, sibling, "write")).toBeNull();
    expect(projectTargetRefusal(coordinator, elsewhere, "write")).toMatch(
      /own project/,
    );
    expect(projectTargetRefusal(undefined, sibling, "write")).toBeNull();
  });

  test("a coordinator renames and messages other projects, and nothing else there", () => {
    const otherProject: ProjectTargetFacts = {
      kind: "project",
      targetId: "p2",
      projectId: "p2",
    };
    const otherTask: ProjectTargetFacts = {
      kind: "session",
      targetId: "s9",
      projectId: "p2",
    };
    expect(projectTargetRefusal(coordinator, otherProject, "rename")).toBeNull();
    expect(projectTargetRefusal(coordinator, otherProject, "message")).toBeNull();
    expect(projectTargetRefusal(coordinator, otherProject, "write")).toMatch(
      /own project/,
    );
    expect(projectTargetRefusal(coordinator, otherTask, "rename")).toMatch(
      /own project/,
    );
    expect(projectTargetRefusal(coordinator, otherTask, "message")).toMatch(
      /own project/,
    );
    expect(projectTargetRefusal(child, otherProject, "message")).toBeNull();
  });

  test(
    "a token's chat resolves to the coordinator's project or the project session",
    async () => {
      const f = await fixture();
      const projectChat = await f.asUser.mutation(api.sessions.ensureOwned, {
        owner: { kind: "project", projectId: f.projectId },
      });
      const taskChat = await f.asUser.mutation(api.sessions.ensureOwned, {
        owner: { kind: "work", sessionId: f.a },
      });
      const resolve = (args: {
        entityId?: string;
        chatId?: string;
      }) => f.t.query(internal.mcp.projectQueries.resolveCallerOwner, args);
      const coordinatorOwner = await resolve({
        entityId: projectChat.sessionId,
        chatId: projectChat.chatId,
      });
      expect(projectCallerOf(coordinatorOwner ?? undefined)).toEqual({
        role: "coordinator",
        projectId: f.projectId,
      });
      const childOwner = await resolve({
        entityId: taskChat.sessionId,
        chatId: taskChat.chatId,
      });
      expect(projectCallerOf(childOwner ?? undefined)).toEqual({
        role: "child",
        projectId: f.projectId,
        sessionId: f.a,
      });
      const sessionOwner = await resolve({ entityId: taskChat.sessionId });
      expect(projectCallerOf(sessionOwner ?? undefined)).toEqual({
        role: "child",
        projectId: f.projectId,
        sessionId: f.a,
      });
      expect(routineOwnerOf(coordinatorOwner ?? undefined)).toEqual({
        kind: "project",
        projectId: f.projectId,
      });
      expect(routineOwnerOf(childOwner ?? undefined)).toBeUndefined();
      await f.t.run((ctx) => ctx.db.patch(f.a, { projectId: undefined }));
      const standalone = (await resolve({ entityId: f.a })) ?? undefined;
      expect(projectCallerOf(standalone)).toBeUndefined();
      expect(routineOwnerOf(standalone)).toEqual({ kind: "work", sessionId: f.a });
    },
    TIMEOUT_MS,
  );
});

describe("a message to a launched task", () => {
  test(
    "reopens a merged task on a new branch and runs it; a deleted task stays closed",
    async () => {
      const f = await fixture();
      await f.t.run(async (ctx) => {
        await ctx.db.patch(f.a, { workStatus: "done", prState: "merged" });
        await ctx.db.patch(f.b, { workStatus: "done", prState: "merged", deletedAt: 1 });
        await insertMergedPr(ctx, f, f.a, 1);
        await insertMergedPr(ctx, f, f.b, 2);
      });
      const send = (sessionId: Id<"sessions">) =>
        f.t.mutation(internal._projects.reports.answerAskAsCoordinator, {
          sessionId,
          projectId: f.projectId,
          userId: f.userId,
          message: "Also fix the label.",
        });

      expect(await send(f.a)).toBe("reopened");
      const reopened = await f.t.run((ctx) => ctx.db.get(f.a));
      expect(reopened?.workStatus).toBe("in_progress");
      expect(reopened?.branchName).toBe(`eva/session-${f.a}-2`);
      const queued = await f.t.run((ctx) =>
        ctx.db.query("queuedMessages").collect(),
      );
      expect(queued.map((row) => [row.displayContent, row.taskRun])).toEqual([
        ["Also fix the label.", { mode: "implementation" }],
      ]);

      expect(await send(f.b)).toBe("none");
      const deleted = await f.t.run((ctx) => ctx.db.get(f.b));
      expect(deleted?.workStatus).toBe("done");
      expect(deleted?.branchName).toBe(`eva/session-${f.b}`);
    },
    TIMEOUT_MS,
  );

  test(
    "a task whose PRs all merged settles to done only once no turn is queued",
    async () => {
      const f = await fixture();
      const chatId = await f.t.run(async (ctx) => {
        await ctx.db.patch(f.a, { workStatus: "in_progress" });
        await insertMergedPr(ctx, f, f.a, 3);
        const { mainChat } = await sessionAndChat(ctx, f.a);
        await ctx.db.insert("queuedMessages", {
          parentId: mainChat._id,
          userId: f.userId,
          content: "One more thing",
          order: 1,
          createdAt: 1,
        });
        return mainChat._id;
      });
      const settle = () =>
        f.t.mutation(internal._agentTasks.settle.settleTaskAfterTurn, {
          sessionId: f.a,
          workflowId: "no-workflow",
        });
      await settle();
      expect((await f.t.run((ctx) => ctx.db.get(f.a)))?.workStatus).toBe(
        "in_progress",
      );
      await f.t.run(async (ctx) => {
        for (const row of await ctx.db
          .query("queuedMessages")
          .withIndex("by_parent_and_order", (q) => q.eq("parentId", chatId))
          .collect()) {
          await ctx.db.delete(row._id);
        }
      });
      await settle();
      expect((await f.t.run((ctx) => ctx.db.get(f.a)))?.workStatus).toBe("done");
    },
    TIMEOUT_MS,
  );
});

describe("a project task's pull request", () => {
  test(
    "is only its own, never the project's merged PR",
    async () => {
      const f = await fixture();
      await f.t.run(async (ctx) => {
        await ctx.db.patch(f.projectId, {
          prUrl: "https://github.com/vvedantb/eva/pull/2027",
          prState: "merged",
        });
      });
      const chatPrUrl = async () =>
        (
          await f.t.query(internal.mcp.chatSelfQueries.getChatDetails, {
            kind: "session",
            id: f.a,
            repoId: f.repoId,
          })
        )?.prUrl;

      expect(await chatPrUrl()).toBeUndefined();

      const own = "https://github.com/vvedantb/eva/pull/2128";
      await f.t.run((ctx) => ctx.db.patch(f.a, { prUrl: own }));
      expect(await chatPrUrl()).toBe(own);
    },
    TIMEOUT_MS,
  );
});

describe("a task that merges its own PR mid-turn", () => {
  test(
    "settles only after its turn's workflow has published the branch",
    async () => {
      const f = await fixture();
      const { turn, sessionId, workflowId } = await f.t.run(async (ctx) => {
        await insertMergedPr(ctx, f, f.a, 4);
        const { mainChat: chat, session } = await sessionAndChat(ctx, f.a);
        await ctx.db.patch(session._id, {
          status: "active",
          sandboxId: "sandbox-task-a",
        });
        const turnId = await openSessionChatTurn(ctx, {
          chatId: chat._id,
          sessionId: session._id,
          streamingEntityId: String(chat._id),
          model: DEFAULT_AI_MODEL,
          repoId: f.repoId,
        });
        const started = await workflowManager.start(
          ctx,
          internal.sessionWorkflow.sessionExecuteWorkflow,
          {
            chatId: chat._id,
            message: "Merge your PR",
            model: DEFAULT_AI_MODEL,
            userId: f.userId,
            installationId: 1,
            turnId,
          },
          { startAsync: true },
        );
        await ctx.db.patch(turnId, { workflowId: started });
        return {
          turn: await ctx.db.get(turnId),
          sessionId: session._id,
          workflowId: started,
        };
      });
      if (!turn) throw new Error("turn missing");
      const facts = () =>
        f.t.run(async (ctx) => ({
          task: (await ctx.db.get(f.a))?.workStatus,
          sandbox: (await ctx.db.get(sessionId))?.status,
        }));

      await f.t.run((ctx) => closeTurn(ctx, turn, "done"));
      expect(await facts()).toEqual({ task: "in_progress", sandbox: "active" });

      expect(await f.t.run((ctx) => settleSessionPrs(ctx, f.a))).toBe(false);
      expect(await facts()).toEqual({ task: "in_progress", sandbox: "active" });

      await f.t.mutation(internal._agentTasks.settle.settleTaskAfterTurn, {
        sessionId: f.a,
        workflowId,
      });
      expect(await facts()).toEqual({ task: "done", sandbox: "stopping" });
    },
    TIMEOUT_MS,
  );
});

async function insertMergedPr(
  ctx: MutationCtx,
  f: Fixture,
  sessionId: Id<"sessions">,
  prNumber: number,
): Promise<void> {
  await ctx.db.insert("pullRequests", {
    repoId: f.repoId,
    prUrl: `https://github.com/vvedantb/eva/pull/${prNumber}`,
    prNumber,
    headBranch: `eva/session-${sessionId}`,
    state: "merged",
    primary: true,
    origin: "eva",
    owner: { kind: "session", sessionId },
    createdAt: 1,
    updatedAt: 1,
  });
}
