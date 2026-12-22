import { convexTest } from "convex-test";
import workflow from "@convex-dev/workflow/test";
import { afterEach, beforeEach, describe, expect, test, vi } from "bun:test";
import { api } from "../convex/_generated/api";
import schema from "../convex/schema";
import { DEFAULT_AI_MODEL, PROJECT_TASK_DEFAULT_MODEL } from "../convex/validators";
import { openTurn } from "../convex/_chat/turnStore";
import { ensureCoordinatorSession, ownedSessionBusy } from "../convex/_sessions/ownedSession";
import { sessionAccountHolder } from "../convex/_projects/projectAccount";
import {
  buildProjectBranchName,
  buildSessionBranchName,
} from "../convex/_git/branchNames";
import { modules } from "./_helpers/convexModules";
import { createProjectSession } from "./_helpers/projectSessions";

const TIMEOUT_MS = 30_000;
const CLERK_ID = "clerk|project-sessions";

async function fixture() {
  const t = convexTest(schema, modules);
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
    const taskId = await createProjectSession(ctx, {
      repoId,
      projectId,
      title: "Project task",
      createdBy: userId,
    });
    return { userId, repoId, projectId, taskId };
  });
  return { t, asUser: t.withIdentity({ subject: CLERK_ID }), ...ids };
}

type Fixture = Awaited<ReturnType<typeof fixture>>;

const ensureProjectSession = (f: Fixture) =>
  f.asUser.mutation(api.sessions.ensureOwned, {
    owner: { kind: "project", projectId: f.projectId },
  });

describe("projects on sessions", () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  test(
    "a project owns one hidden coordinator session, and each project session is its own work session",
    async () => {
      const f = await fixture();
      const first = await ensureProjectSession(f);
      expect(await ensureProjectSession(f)).toEqual(first);
      expect(
        await f.asUser.query(api.sessions.list, { repoId: f.repoId }),
      ).toEqual([]);

      const taskChat = await f.asUser.mutation(api.sessions.ensureOwned, {
        owner: { kind: "work", sessionId: f.taskId },
      });
      expect(taskChat.sessionId).toBe(f.taskId);
      expect(taskChat.sessionId).not.toBe(first.sessionId);
      expect(
        await f.asUser.mutation(api.sessions.ensureOwned, {
          owner: { kind: "work", sessionId: f.taskId },
        }),
      ).toEqual(taskChat);
      const [chat, taskSession, projectSession] = await f.t.run(
        async (ctx) => [
          await ctx.db.get(taskChat.chatId),
          await ctx.db.get(taskChat.sessionId),
          await ctx.db.get(first.sessionId),
        ],
      );
      expect(chat?.sessionId).toBe(taskSession?._id);
      expect(taskSession).toMatchObject({
        projectId: f.projectId,
        workStatus: "todo",
        branchName: buildSessionBranchName(f.taskId),
        status: "closed",
      });
      expect(taskSession?.owner).toBeUndefined();
      expect(projectSession).toMatchObject({
        coordinatorOf: f.projectId,
        branchName: buildProjectBranchName(f.projectId),
      });
    },
    TIMEOUT_MS,
  );

  test(
    "two tasks of one project are busy apart: a reply in one holds neither the other nor the project",
    async () => {
      const f = await fixture();
      const other = await f.t.run(async (ctx) =>
        createProjectSession(ctx, {
          repoId: f.repoId,
          projectId: f.projectId,
          title: "Second project task",
          createdBy: f.userId,
        }),
      );
      const { sessionId, chatId } = await f.asUser.mutation(
        api.sessions.ensureOwned,
        { owner: { kind: "work", sessionId: f.taskId } },
      );
      await ensureProjectSession(f);
      await f.t.run(async (ctx) => {
        await openTurn(ctx, {
          entityId: chatId,
          sessionId,
          streamingEntityId: String(chatId),
          model: DEFAULT_AI_MODEL,
          repoId: f.repoId,
        });
      });
      const busy = await f.t.run(async (ctx) => [
        await ownedSessionBusy(ctx.db, { kind: "work", sessionId: f.taskId }),
        await ownedSessionBusy(ctx.db, { kind: "work", sessionId: other }),
        await ownedSessionBusy(ctx.db, {
          kind: "project",
          projectId: f.projectId,
        }),
      ]);
      expect(busy).toEqual([true, false, false]);
    },
    TIMEOUT_MS,
  );

  test(
    "a project's coordinator session stays open through edits; archive retires it, unarchive revives it",
    async () => {
      const f = await fixture();
      const { sessionId } = await ensureProjectSession(f);
      await f.asUser.mutation(api.projects.update, {
        id: f.projectId,
        title: "Renamed",
      });
      const after = await f.t.run((ctx) => ctx.db.get(sessionId));
      expect(after?.archive).toBeUndefined();
      await f.asUser.mutation(api.projects.archive, { id: f.projectId });
      const archived = await f.t.run((ctx) => ctx.db.get(sessionId));
      expect(archived?.archive).toBeDefined();
      await f.asUser.mutation(api.projects.unarchive, { id: f.projectId });
      const revived = await f.t.run((ctx) => ctx.db.get(sessionId));
      expect(revived?.archive).toBeUndefined();
    },
    TIMEOUT_MS,
  );

  test(
    "Mark as Done retires the coordinator session; Reopen revives it",
    async () => {
      const f = await fixture();
      const { sessionId } = await ensureProjectSession(f);
      await f.asUser.mutation(api.projects.setCompleted, {
        id: f.projectId,
        completed: true,
      });
      const retired = await f.t.run((ctx) => ctx.db.get(sessionId));
      expect(retired?.archive).toBeDefined();
      await f.asUser.mutation(api.projects.setCompleted, {
        id: f.projectId,
        completed: false,
      });
      vi.advanceTimersByTime(1);
      await f.t.finishInProgressScheduledFunctions();
      const revived = await f.t.run((ctx) => ctx.db.get(sessionId));
      expect(revived?.archive).toBeUndefined();
    },
    TIMEOUT_MS,
  );

  test(
    "a contributor reaches the coordinator: the project's sandbox starts",
    async () => {
      const f = await fixture();
      workflow.register(f.t);
      const { sessionId } = await ensureProjectSession(f);
      await f.asUser.mutation(api.sessions.startSandbox, { sessionId });
      const session = await f.t.run((ctx) => ctx.db.get(sessionId));
      expect(session?.status).toBe("starting");
    },
    TIMEOUT_MS,
  );

  test(
    "a project task whose coordinator runs Opus still starts on Sonnet",
    async () => {
      const f = await fixture();
      const taskId = await f.t.run(async (ctx) => {
        const project = await ctx.db.get(f.projectId);
        if (!project) throw new Error("project missing");
        const { mainChat } = await ensureCoordinatorSession(ctx, project);
        await ctx.db.patch(mainChat._id, { lastModel: "claude:opus" });
        return await createProjectSession(ctx, {
          repoId: f.repoId,
          projectId: f.projectId,
          title: "Second project task",
          createdBy: f.userId,
        });
      });
      const { chatId } = await f.asUser.mutation(api.sessions.ensureOwned, {
        owner: { kind: "work", sessionId: taskId },
      });
      const chat = await f.t.run((ctx) => ctx.db.get(chatId));
      expect(chat?.lastModel).toBe("claude:sonnet");
    },
    TIMEOUT_MS,
  );

  test(
    "a person chatting in a child task keeps an explicit account, unlocked as the project owner",
    async () => {
      const f = await fixture();
      const { creatorId, accountId } = await f.t.run(async (ctx) => {
        const creatorId = await ctx.db.insert("users", {
          clerkId: "clerk|task-creator",
        });
        const now = Date.now();
        const accountId = await ctx.db.insert("userProviderAccounts", {
          userId: f.userId,
          provider: "claude",
          label: "Project account",
          credentials: [],
          createdAt: now,
          updatedAt: now,
        });
        const project = await ctx.db.get(f.projectId);
        if (!project) throw new Error("project missing");
        const { mainChat } = await ensureCoordinatorSession(ctx, project);
        await ctx.db.patch(mainChat._id, {
          lastModel: DEFAULT_AI_MODEL,
          providerAccountId: accountId,
        });
        await ctx.db.patch(f.taskId, { createdBy: creatorId });
        return { creatorId, accountId };
      });
      const { sessionId, chatId } = await f.asUser.mutation(
        api.sessions.ensureOwned,
        { owner: { kind: "work", sessionId: f.taskId } },
      );
      const seeded = await f.t.run((ctx) => ctx.db.get(chatId));
      expect(seeded?.providerAccountId).toBeUndefined();
      expect(seeded?.lastModel).toBe(PROJECT_TASK_DEFAULT_MODEL);
      const holders = await f.t.run(async (ctx) => {
        const session = await ctx.db.get(sessionId);
        if (!session) throw new Error("session missing");
        return [
          await sessionAccountHolder(ctx.db, session, accountId),
          await sessionAccountHolder(ctx.db, session, undefined),
        ];
      });
      expect(holders).toEqual([f.userId, creatorId]);
      await f.asUser.mutation(api.sessionChats.setProviderAccountId, {
        chatId,
        providerAccountId: accountId,
      });
    },
    TIMEOUT_MS,
  );
});

test(
  "a person with a personal account starts a project: Eva's chat and a child task run on it, not Team",
  async () => {
    const f = await fixture();
    const accountId = await f.t.run(async (ctx) => {
      const now = Date.now();
      return await ctx.db.insert("userProviderAccounts", {
        userId: f.userId,
        provider: "claude",
        label: "Mine",
        credentials: [],
        createdAt: now,
        updatedAt: now,
      });
    });
    const projectId = await f.asUser.mutation(api.projects.create, {
      repoId: f.repoId,
      rawInput: "Ship it",
    });
    const eva = await f.asUser.mutation(api.sessions.ensureOwned, {
      owner: { kind: "project", projectId },
    });
    const taskId = await f.t.run((ctx) =>
      createProjectSession(ctx, {
        repoId: f.repoId,
        projectId,
        title: "Child task",
        createdBy: f.userId,
      }),
    );
    const child = await f.asUser.mutation(api.sessions.ensureOwned, {
      owner: { kind: "work", sessionId: taskId },
    });
    const [evaAccount, childAccount, holder] = await f.t.run(async (ctx) => {
      const session = await ctx.db.get(child.sessionId);
      if (!session) throw new Error("session missing");
      const childChat = await ctx.db.get(child.chatId);
      return [
        (await ctx.db.get(eva.chatId))?.providerAccountId,
        childChat?.providerAccountId,
        await sessionAccountHolder(ctx.db, session, childChat?.providerAccountId),
      ];
    });
    expect(evaAccount).toBe(accountId);
    expect(childAccount).toBe(accountId);
    expect(holder).toBe(f.userId);
  },
  TIMEOUT_MS,
);
