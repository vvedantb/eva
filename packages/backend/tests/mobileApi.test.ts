import { convexTest } from "convex-test";
import workflow from "@convex-dev/workflow/test";
import { afterEach, beforeEach, describe, expect, test, vi } from "bun:test";
import { api, internal } from "../convex/_generated/api";
import schema from "../convex/schema";
import type { FunctionArgs } from "convex/server";
import type { Id } from "../convex/_generated/dataModel";
import { DEFAULT_AI_MODEL, normalizeAIModel } from "../convex/_validators/aiModels";
import { messageLinkHref } from "@eva/shared/messageLink";
import {
  MENTION_TOKEN_REGEX,
  mentionTokensToChipLinks,
  parseMentionChipHref,
  sessionMenuActions,
  systemSkillTokenId,
  tokenizeMentionText,
  QUICK_TASK_LIST_DEFAULTS,
  applyQuickTaskFilters,
  groupByBoardColumn,
  runAllPlan,
  startAll,
} from "@eva/shared";
import { SKILL_TOKEN_REGEX } from "../convex/_mentions/skillToken";
import { openSessionChatTurn } from "../convex/_chat/turnStore";
import { hasActiveTaskRun } from "../convex/_agentTasks/taskRunStatus";
import { readBoard } from "./_helpers/board";
import { modules } from "./_helpers/convexModules";

const TIMEOUT_MS = 30_000;
const CLERK_ID = "clerk|mobile-api";

async function fixture() {
  const t = convexTest(schema, modules);
  workflow.register(t);
  const ids = await t.run(async (ctx) => {
    const now = Date.now();
    const userId = await ctx.db.insert("users", { clerkId: CLERK_ID, fullName: "Ada Lovelace" });
    const strangerId = await ctx.db.insert("users", {});
    const repoId = await ctx.db.insert("githubRepos", {
      owner: "vvedantb",
      name: "eva",
      installationId: 1,
      connectedBy: userId,
    });
    const strangerRepoId = await ctx.db.insert("githubRepos", {
      owner: "someone",
      name: "else",
      installationId: 2,
      connectedBy: strangerId,
    });
    const sessionId = await ctx.db.insert("sessions", {
      repoId,
      userId,
      createdBy: userId,
      workStatus: "in_progress",
      title: "Fix the login bug",
      status: "active",
      numId: 42,
    });
    const chatId = await ctx.db.insert("sessionChats", {
      sessionId,
      repoId,
      userId,
      lastModel: "codex:gpt-5.6-sol",
    });
    const closedSessionId = await ctx.db.insert("sessions", {
      repoId,
      userId: strangerId,
      createdBy: strangerId,
      workStatus: "in_progress",
      title: "Old work",
      status: "closed",
      numId: 43,
      deletedAt: now,
    });
    const closedChatId = await ctx.db.insert("sessionChats", {
      sessionId: closedSessionId,
      repoId,
      userId: strangerId,
    });
    const quickSessionId = await ctx.db.insert("sessions", {
      repoId,
      userId,
      title: "Bump the deps",
      status: "closed",
      workStatus: "in_progress",
      numId: 7,
      createdAt: now,
      updatedAt: now,
      createdBy: userId,
    });
    const quickChatId = await ctx.db.insert("sessionChats", {
      sessionId: quickSessionId,
      repoId,
      userId,
      lastModel: "claude:opus",
    });
    const projectId = await ctx.db.insert("projects", {
      repoId,
      userId,
      title: "Billing revamp",
      rawInput: "revamp billing",
      numId: 3,
    });
    const strangerSessionId = await ctx.db.insert("sessions", {
      repoId: strangerRepoId,
      userId: strangerId,
      title: "Not yours",
      status: "closed",
      workStatus: "todo",
      createdAt: now,
      updatedAt: now,
      createdBy: strangerId,
    });
    await ctx.db.insert("sessionChats", { sessionId: strangerSessionId, repoId: strangerRepoId, userId: strangerId });
    return { userId, repoId, sessionId, chatId, closedChatId, quickSessionId, quickChatId, projectId, strangerSessionId };
  });
  return { t, ids, asUser: t.withIdentity({ subject: CLERK_ID }) };
}

type Fixture = Awaited<ReturnType<typeof fixture>>;

async function ownedChatId(asUser: Fixture["asUser"], owner: FunctionArgs<typeof api.sessions.getOwnedWithSeed>["owner"]) {
  const owned = (await asUser.query(api.sessions.getOwnedWithSeed, { owner }))?.session;
  if (!owned) throw new Error("The owner has no session");
  return owned.chatId;
}

async function sent(t: Fixture["t"], parentId: Id<"sessionChats"> | Id<"projects">) {
  return await t.run(async (ctx) => {
    const queued = await ctx.db
      .query("queuedMessages")
      .withIndex("by_parent_and_order", (q) => q.eq("parentId", parentId))
      .collect();
    const messages = await ctx.db
      .query("messages")
      .withIndex("by_parent", (q) => q.eq("parentId", parentId))
      .collect();
    return [
      ...queued
        .filter((row) => row.shownAsSent !== true)
        .map((row) => ({ content: row.content, model: row.model, userId: row.userId })),
      ...messages
        .filter((row) => row.role === "user")
        .map((row) => ({ content: row.content, model: row.model, userId: row.userId })),
    ];
  });
}

describe("mobile api", () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  test(
    "the old mobile.* names still answer, for installed APKs",
    async () => {
      const { ids, asUser } = await fixture();
      const viaAlias = await asUser.query(api.mobile.getChat, { target: ids.sessionId });
      const viaChats = await asUser.query(api.chats.get, { target: ids.sessionId });
      expect(viaAlias).toEqual(viaChats);
      expect(viaAlias).toMatchObject({ kind: "session", canReply: true });
    },
    TIMEOUT_MS,
  );

  test(
    "getChat lets the app reply in session, task and project chats",
    async () => {
      const { ids, asUser } = await fixture();
      const session = await asUser.query(api.chats.get, { target: ids.sessionId });
      const task = await asUser.query(api.chats.get, { target: ids.quickSessionId });
      const project = await asUser.query(api.chats.get, { target: ids.projectId });
      const closed = await asUser.query(api.chats.get, { target: ids.closedChatId });
      expect(session).toMatchObject({ kind: "session", canReply: true, model: "codex:gpt-5.6-sol" });
      expect(task).toMatchObject({ kind: "session", canReply: true, model: "claude:opus", session: { id: ids.quickSessionId } });
      expect(project).toMatchObject({ kind: "project", canReply: true, webPath: "/vvedantb/eva/projects/3" });
      expect(closed).toMatchObject({ canReply: false });
    },
    TIMEOUT_MS,
  );

  test(
    "listChats carries each session's PR link and state",
    async () => {
      const { t, ids, asUser } = await fixture();
      const [before] = await asUser.query(api.mobile.listChats, {});
      expect(before).not.toHaveProperty("prUrl");
      expect(before).not.toHaveProperty("prState");
      await t.run(async (ctx) => {
        await ctx.db.patch(ids.sessionId, { prUrl: "https://github.com/vvedantb/eva/pull/1", prState: "merged" });
      });
      expect(await asUser.query(api.mobile.listChats, {})).toContainEqual(
        expect.objectContaining({
          sessionId: ids.sessionId,
          prUrl: "https://github.com/vvedantb/eva/pull/1",
          prState: "merged",
        }),
      );
    },
    TIMEOUT_MS,
  );

  test(
    "listChats marks a session working while one of its chats has a turn open, as the web list",
    async () => {
      const { t, ids, asUser } = await fixture();
      const working = async () => (await asUser.query(api.mobile.listChats, {}))[0]?.isExecuting;
      expect(await working()).toBe(false);
      const turnId = await t.run((ctx) =>
        ctx.db.insert("turns", {
          entityId: ids.chatId,
          sessionId: ids.sessionId,
          streamingEntityId: String(ids.chatId),
          state: "running",
          open: true,
          turnStartedAt: Date.now(),
          leaseExpiresAt: Date.now() + 60_000,
          leaseGeneration: 1,
          model: "claude:sonnet",
          repoId: ids.repoId,
        }),
      );
      expect(await working()).toBe(true);
      await t.run((ctx) => ctx.db.patch(turnId, { open: false }));
      expect(await working()).toBe(false);
    },
    TIMEOUT_MS,
  );

  test(
    "sendMessage delivers to each chat kind with its sticky model",
    async () => {
      const { t, ids, asUser } = await fixture();
      await asUser.mutation(api.chats.send, { timeZone: "UTC", target: ids.sessionId, message: " hi session " });
      await asUser.mutation(api.chats.send, { timeZone: "UTC", target: ids.quickSessionId, message: "hi task" });
      await asUser.mutation(api.chats.send, { timeZone: "UTC", target: ids.projectId, message: "hi project" });
      expect(await sent(t, ids.chatId)).toEqual([
        { content: "hi session", model: "codex:gpt-5.6-sol", userId: ids.userId },
      ]);
      expect(await sent(t, ids.quickChatId)).toEqual([
        { content: "hi task", model: "claude:opus", userId: ids.userId },
      ]);
      const projectChatId = await ownedChatId(asUser, { kind: "project", projectId: ids.projectId });
      expect(await sent(t, ids.projectId)).toEqual([]);
      expect(await sent(t, projectChatId)).toEqual([
        { content: "hi project", model: DEFAULT_AI_MODEL, userId: ids.userId },
      ]);
    },
    TIMEOUT_MS,
  );

  test(
    "sendMessage queues behind a quick task's running run",
    async () => {
      const { t, ids, asUser } = await fixture();
      const { quickSessionId: sessionId, quickChatId: chatId } = ids;
      await t.run((ctx) =>
        openSessionChatTurn(ctx, {
          chatId,
          sessionId,
          streamingEntityId: String(chatId),
          model: DEFAULT_AI_MODEL,
          repoId: ids.repoId,
          taskRun: { mode: "implementation" },
        }),
      );
      await asUser.mutation(api.chats.send, { timeZone: "UTC", target: ids.quickSessionId, message: "next" });
      const queued = await t.run((ctx) =>
        ctx.db
          .query("queuedMessages")
          .withIndex("by_parent_and_order", (q) => q.eq("parentId", chatId))
          .collect(),
      );
      expect(queued.map((row) => row.content)).toEqual(["next"]);
    },
    TIMEOUT_MS,
  );

  test(
    "sendMessage refuses a closed chat and a repo you cannot access",
    async () => {
      const { ids, asUser } = await fixture();
      await expect(
        asUser.mutation(api.chats.send, { timeZone: "UTC", target: ids.closedChatId, message: "hi" }),
      ).rejects.toThrow("This chat is closed");
      await expect(
        asUser.mutation(api.chats.send, { timeZone: "UTC", target: ids.strangerSessionId, message: "hi" }),
      ).rejects.toThrow("Not authorized");
      await expect(asUser.mutation(api.chats.send, { timeZone: "UTC", target: "nope", message: "hi" })).rejects.toThrow(
        "Chat not found",
      );
    },
    TIMEOUT_MS,
  );

  test(
    "stopTurn clears the running turn and refuses a stranger's chat",
    async () => {
      const { t, ids, asUser } = await fixture();
      const requestedAt = Date.now();
      const { chatId: projectChatId } = await asUser.mutation(api.sessions.ensureOwned, {
        owner: { kind: "project", projectId: ids.projectId },
      });
      await t.run(async (ctx) => {
        await ctx.db.patch(ids.chatId, { pendingTurn: { prompt: "work", requestedAt } });
        await ctx.db.patch(projectChatId, { pendingTurn: { prompt: "work", requestedAt } });
      });
      await asUser.mutation(api.chats.stop, { target: ids.sessionId });
      await asUser.mutation(api.chats.stop, { target: ids.projectId });
      await asUser.mutation(api.chats.stop, { target: ids.quickSessionId });
      const [chat, projectChat] = await t.run(async (ctx) => [
        await ctx.db.get(ids.chatId),
        await ctx.db.get(projectChatId),
      ]);
      expect(chat?.pendingTurn).toBeUndefined();
      expect(projectChat?.pendingTurn).toBeUndefined();
      await expect(asUser.mutation(api.chats.stop, { target: ids.strangerSessionId })).rejects.toThrow(
        "Not authorized",
      );
    },
    TIMEOUT_MS,
  );

  test(
    "stop in a project's session stops the chat it names, not the Main chat",
    async () => {
      const { t, ids, asUser } = await fixture();
      const requestedAt = Date.now();
      const { sessionId, chatId: mainChatId } = await asUser.mutation(api.sessions.ensureOwned, {
        owner: { kind: "project", projectId: ids.projectId },
      });
      const otherChatId = await t.run(async (ctx) => {
        await ctx.db.patch(mainChatId, { pendingTurn: { prompt: "main", requestedAt } });
        return await ctx.db.insert("sessionChats", {
          sessionId,
          repoId: ids.repoId,
          userId: ids.userId,
          createdBy: ids.userId,
          updatedAt: requestedAt,
          pendingTurn: { prompt: "other", requestedAt },
        });
      });
      await asUser.mutation(api.chats.stop, { target: otherChatId });
      const [main, other] = await t.run(async (ctx) => [
        await ctx.db.get(mainChatId),
        await ctx.db.get(otherChatId),
      ]);
      expect(other?.pendingTurn).toBeUndefined();
      expect(main?.pendingTurn?.prompt).toBe("main");
    },
    TIMEOUT_MS,
  );

  test(
    "startSession creates a session whose Main chat holds the prompt",
    async () => {
      const { t, ids, asUser } = await fixture();
      const { sessionId, numId } = await asUser.mutation(api.chats.start, {
        repoId: ids.repoId,
        prompt: "Add dark mode",
      });
      expect(numId).toBeGreaterThan(0);
      const chat = await asUser.query(api.chats.get, { target: sessionId });
      expect(chat).toMatchObject({ kind: "session", canReply: true });
      if (!chat) throw new Error("no chat");
      expect(await sent(t, chat.parentId)).toEqual([
        { content: "Add dark mode", model: DEFAULT_AI_MODEL, userId: ids.userId },
      ]);
      await expect(asUser.mutation(api.chats.start, { repoId: ids.repoId, prompt: "  " })).rejects.toThrow();
    },
    TIMEOUT_MS,
  );

  test(
    "getChat carries the sticky traits and the live sandbox branch",
    async () => {
      const { t, ids, asUser } = await fixture();
      await t.run(async (ctx) => {
        await ctx.db.patch(ids.chatId, { lastReasoningLevel: "high", lastFastMode: true });
        await ctx.db.patch(ids.sessionId, { sandboxBranch: "eva/fix-login", branchName: "eva/fix-login" });
      });
      expect(await asUser.query(api.chats.get, { target: ids.sessionId })).toMatchObject({
        traits: { effortLevel: "high", fastMode: true },
        intendedBranch: "eva/fix-login",
      });
      await t.run((ctx) => ctx.db.patch(ids.sessionId, { status: "closed" }));
      expect(await asUser.query(api.chats.get, { target: ids.sessionId })).not.toHaveProperty("sandboxBranch");
      await t.run((ctx) => ctx.db.patch(ids.sessionId, { status: "active" }));
      expect(await asUser.query(api.chats.get, { target: ids.sessionId })).toMatchObject({
        sandboxBranch: "eva/fix-login",
      });
    },
    TIMEOUT_MS,
  );

  test(
    "getChat says whether the sandbox runs, as the web composer reads it",
    async () => {
      const { t, ids, asUser } = await fixture();
      const owned = await asUser.mutation(api.sessions.ensureOwned, { owner: { kind: "project", projectId: ids.projectId } });
      const sessionIds = [ids.sessionId, ids.quickSessionId, owned.sessionId];
      const awake = async () =>
        Promise.all(
          [ids.sessionId, ids.quickSessionId, ids.projectId].map(
            async (target) => (await asUser.query(api.chats.get, { target }))?.sandboxActive,
          ),
        );
      const setStatus = (status: "closed" | "active") =>
        t.run(async (ctx) => {
          for (const sessionId of sessionIds) await ctx.db.patch(sessionId, { status });
        });
      await setStatus("closed");
      expect(await awake()).toEqual([false, false, false]);
      await setStatus("active");
      expect(await awake()).toEqual([true, true, true]);
    },
    TIMEOUT_MS,
  );

  test(
    "getChat carries the pull request the web Review pane diffs",
    async () => {
      const { t, ids, asUser } = await fixture();
      const prUrl = "https://github.com/vvedantb/eva/pull/12";
      const projectPr = "https://github.com/vvedantb/eva/pull/13";
      expect(await asUser.query(api.chats.get, { target: ids.sessionId })).not.toHaveProperty("prUrl");
      await t.run(async (ctx) => {
        await ctx.db.patch(ids.sessionId, { prUrl });
        await ctx.db.patch(ids.quickSessionId, { prUrl });
        await ctx.db.patch(ids.projectId, { prUrl: projectPr });
      });
      expect(await asUser.query(api.chats.get, { target: ids.sessionId })).toMatchObject({ prUrl });
      expect(await asUser.query(api.chats.get, { target: ids.quickSessionId })).toMatchObject({ prUrl });
      expect(await asUser.query(api.chats.get, { target: ids.projectId })).toMatchObject({ prUrl: projectPr });
      await t.run((ctx) => ctx.db.patch(ids.quickSessionId, { projectId: ids.projectId }));
      expect(await asUser.query(api.chats.get, { target: ids.quickSessionId })).toMatchObject({ prUrl });
    },
    TIMEOUT_MS,
  );

  test(
    "setChatModel sets the sticky model and traits a reply then uses",
    async () => {
      const { t, ids, asUser } = await fixture();
      await asUser.mutation(api.chats.setModel, { target: ids.sessionId, model: "claude:opus", reasoningLevel: "low" });
      await asUser.mutation(api.chats.setModel, { target: ids.projectId, model: "claude:opus" });
      await asUser.mutation(api.chats.setModel, { target: ids.projectId, reasoningLevel: "low" });
      expect(await asUser.query(api.chats.get, { target: ids.sessionId })).toMatchObject({
        model: "claude:opus",
        traits: { effortLevel: "low" },
      });
      expect(await asUser.query(api.chats.get, { target: ids.projectId })).toMatchObject({
        model: "claude:opus",
        traits: { effortLevel: "low" },
      });
      await asUser.mutation(api.chats.send, { timeZone: "UTC", target: ids.sessionId, message: "hi" });
      expect(await sent(t, ids.chatId)).toEqual([{ content: "hi", model: "claude:opus", userId: ids.userId }]);
      await expect(
        asUser.mutation(api.chats.setModel, { target: ids.closedChatId, model: "claude:opus" }),
      ).rejects.toThrow("This chat is closed");
      await expect(
        asUser.mutation(api.chats.setModel, { target: ids.strangerSessionId, model: "claude:opus" }),
      ).rejects.toThrow("Not authorized");
    },
    TIMEOUT_MS,
  );

  test(
    "a quick task on its session picks its model and traits on the session chat, and a reply runs on them",
    async () => {
      const { t, ids, asUser } = await fixture();
      const chatId = ids.quickChatId;
      expect(await asUser.query(api.chats.get, { target: ids.quickSessionId })).toMatchObject({
        kind: "session",
        parentId: chatId,
        model: "claude:opus",
        session: { id: ids.quickSessionId, chatId },
      });
      await asUser.mutation(api.chats.setModel, { target: ids.quickSessionId, model: "claude:sonnet", reasoningLevel: "low" });
      expect(await asUser.query(api.chats.get, { target: chatId })).toMatchObject({
        kind: "session",
        model: "claude:sonnet",
        traits: { effortLevel: "low" },
      });
      await asUser.mutation(api.chats.send, { timeZone: "UTC", target: ids.quickSessionId, message: "hi" });
      expect(await sent(t, chatId)).toEqual([{ content: "hi", model: "claude:sonnet", userId: ids.userId }]);
    },
    TIMEOUT_MS,
  );

  test(
    "getChat carries a session chat's sticky account, which anyone in the session may change",
    async () => {
      const { t, ids, asUser } = await fixture();
      const accountId = await t.run((ctx) =>
        ctx.db.insert("userProviderAccounts", {
          userId: ids.userId,
          provider: "codex",
          label: "Mine",
          credentials: [],
          createdAt: Date.now(),
          updatedAt: Date.now(),
        }),
      );
      await asUser.mutation(api.sessionChats.setProviderAccountId, { chatId: ids.chatId, providerAccountId: accountId });
      const chat = await asUser.query(api.chats.get, { target: ids.sessionId });
      expect(chat).toMatchObject({ providerAccountId: accountId, session: { chatId: ids.chatId } });
      expect(await asUser.query(api.chats.get, { target: ids.projectId })).toMatchObject({
        project: { id: ids.projectId },
      });
    },
    TIMEOUT_MS,
  );

  test(
    "startSession takes the model picker's account: null is Team, absent the user's own default",
    async () => {
      const { t, ids, asUser } = await fixture();
      const accountId = await t.run((ctx) =>
        ctx.db.insert("userProviderAccounts", {
          userId: ids.userId,
          provider: "codex",
          label: "Mine",
          credentials: [],
          createdAt: Date.now(),
          updatedAt: Date.now(),
        }),
      );
      const accountOf = async (sessionId: Id<"sessions">) =>
        (await asUser.query(api.chats.get, { target: sessionId }))?.providerAccountId;
      const model = "codex:gpt-5.6-sol";
      const picked = await asUser.mutation(api.chats.start, { repoId: ids.repoId, prompt: "a", model, providerAccountId: accountId });
      const team = await asUser.mutation(api.chats.start, { repoId: ids.repoId, prompt: "b", model, providerAccountId: null });
      expect(await accountOf(picked.sessionId)).toBe(accountId);
      expect(await accountOf(team.sessionId)).toBeUndefined();
    },
    TIMEOUT_MS,
  );

  test(
    "startSession takes the composer footer's model, traits and base branch",
    async () => {
      const { t, ids, asUser } = await fixture();
      const { sessionId } = await asUser.mutation(api.chats.start, {
        repoId: ids.repoId,
        prompt: "Add dark mode",
        model: "claude:opus",
        reasoningLevel: "low",
        baseBranch: "staging",
      });
      const session = await t.run((ctx) => ctx.db.get(sessionId));
      expect(session).toMatchObject({ baseBranch: "staging" });
      const chat = await asUser.query(api.chats.get, { target: sessionId });
      if (!chat) throw new Error("no chat");
      expect(chat).toMatchObject({ model: "claude:opus", traits: { effortLevel: "low" } });
      expect(await sent(t, chat.parentId)).toEqual([
        { content: "Add dark mode", model: "claude:opus", userId: ids.userId },
      ]);
    },
    TIMEOUT_MS,
  );

  test(
    "the review screen's Revert, blocker fix and Stack start sessions as the web does",
    async () => {
      const { t, ids, asUser } = await fixture();
      const revert = { title: "Revert #7", message: "Revert merge commit `abc123` on `staging`.", baseBranch: "staging" };
      const reverted = await asUser.mutation(api.chats.start, {
        repoId: ids.repoId,
        title: revert.title,
        prompt: revert.message,
        baseBranch: revert.baseBranch,
      });
      expect(await t.run((ctx) => ctx.db.get(reverted.sessionId))).toMatchObject({ title: "Revert #7", baseBranch: "staging" });
      const chat = await asUser.query(api.chats.get, { target: reverted.sessionId });
      if (!chat) throw new Error("no chat");
      expect((await sent(t, chat.parentId))[0]?.content).toBe(revert.message);

      const stacked = await asUser.mutation(api.chats.start, {
        repoId: ids.repoId,
        prompt: "Follow up",
        baseBranch: "feature",
        stackOnPrNumber: 7,
      });
      expect(await t.run((ctx) => ctx.db.get(stacked.sessionId))).toMatchObject({ baseBranch: "feature", stackOnPrNumber: 7 });
    },
    TIMEOUT_MS,
  );

  test(
    "the New dialog's Run now starts a session that keeps its chips and drops the loaded draft",
    async () => {
      const { t, ids, asUser } = await fixture();
      const draftId = await asUser.mutation(api.sessions.saveDraft, { repoId: ids.repoId, description: "Half an idea" });
      const ran = await asUser.mutation(api.sessions.submitNewWork, {
        repoId: ids.repoId,
        draftId,
        prompt: "Fix the footer",
        priority: "high",
        tags: ["frontend"],
        submit: { kind: "run" },
      });
      const started = ran.session;
      if (!started) throw new Error("no session");
      const session = await t.run((ctx) => ctx.db.get(started.id));
      expect(session?.numId).toBe(started.numId);
      expect(started.id).toBe(ran.sessionId);
      expect(session).toMatchObject({ priority: "high", tags: ["frontend"] });
      expect(await t.run((ctx) => ctx.db.get(draftId))).toBeNull();
    },
    TIMEOUT_MS,
  );

  test(
    "a failed schedule rolls back both creation and draft activation before retry",
    async () => {
      const { t, ids, asUser } = await fixture();
      const input = { repoId: ids.repoId, prompt: "Schedule once" };
      const expired = Date.now() - 100;
      const scheduledAt = Date.now() + 60_000;
      const schedule = (at: number) => ({ kind: "schedule", at }) as const;
      await expect(asUser.mutation(api.sessions.submitNewWork, {
        ...input, submit: schedule(expired),
      })).rejects.toThrow("Scheduled time must be in the future");
      const { sessionId: created } = await asUser.mutation(api.sessions.submitNewWork, {
        ...input, submit: schedule(scheduledAt),
      });
      const rows = await asUser.query(api.sessions.listTodo, { repoId: ids.repoId });
      expect(rows.filter((task) => task.title === input.prompt)).toMatchObject([{ scheduledAt }]);
      const draft = await asUser.mutation(api.sessions.saveDraft, { repoId: ids.repoId, description: input.prompt });
      const activation = { ...input, draftId: draft };
      await expect(asUser.mutation(api.sessions.submitNewWork, {
        ...activation, submit: schedule(expired),
      })).rejects.toThrow("Scheduled time must be in the future");
      expect(await t.run((ctx) => ctx.db.get(draft))).toMatchObject({ workStatus: "draft" });
      await asUser.mutation(api.sessions.submitNewWork, { ...activation, submit: schedule(scheduledAt) });
      for (const id of [created, draft]) {
        expect(await t.run((ctx) => ctx.db.get(id))).toMatchObject({
          workStatus: "todo",
          run: { state: "scheduled", at: scheduledAt },
        });
      }
    },
    TIMEOUT_MS,
  );

  test(
    "the Quick Tasks screen files a task in To Do without a run, lists it first and opens it as a chat",
    async () => {
      const { t, ids, asUser } = await fixture();
      const { sessionId: taskId } = await asUser.mutation(api.sessions.submitNewWork, {
        submit: { kind: "save" } as const,
        repoId: ids.repoId,
        prompt: "Fix the footer\nIt overlaps the tab bar",
        baseBranch: "staging",
        model: "claude:opus",
        reasoningLevel: "low",
        priority: "high",
        tags: ["frontend"],
      });
      const task = await t.run((ctx) => ctx.db.get(taskId));
      expect(task).toMatchObject({
        title: "Fix the footer",
        workStatus: "todo",
        baseBranch: "staging",
        priority: "high",
        tags: ["frontend"],
      });
      expect(task?.run).toBeUndefined();
      expect(await asUser.query(api.chats.get, { target: taskId })).toMatchObject({
        model: "claude:opus",
        traits: { effortLevel: "low" },
      });
      await asUser.mutation(api.sessions.submitNewWork, {
        submit: { kind: "save" } as const,
        repoId: ids.repoId,
        prompt: "Billing step",
        projectId: ids.projectId,
      });
      await asUser.mutation(api.sessions.setOnBoard, { id: taskId, onBoard: true });
      const listed = await readBoard(asUser, ids.repoId);
      const sections = groupByBoardColumn(applyQuickTaskFilters(listed, QUICK_TASK_LIST_DEFAULTS, Date.now()));
      expect(sections.map((section) => [section.column, section.rows.map((row) => row.title)])).toEqual([
        ["todo", ["Fix the footer"]],
        ["in_progress", ["Fix the login bug", "Bump the deps"]],
        ["in_review", []],
        ["done", []],
      ]);
      expect(await asUser.query(api.chats.get, { target: taskId })).toMatchObject({ kind: "session", canReply: true });
    },
    TIMEOUT_MS,
  );

  test(
    "Run All on the Quick Tasks list starts the user's own To Do tasks with the web startExecution and skips a teammate's",
    async () => {
      const { t, ids, asUser } = await fixture();
      const { sessionId: mine } = await asUser.mutation(api.sessions.submitNewWork, { submit: { kind: "save" } as const, repoId: ids.repoId, prompt: "Fix the footer" });
      await asUser.mutation(api.sessions.setOnBoard, { id: mine, onBoard: true });
      const theirs = await t.run(async (ctx) => {
        const teammate = await ctx.db.insert("users", {});
        return await ctx.db.insert("sessions", {
          repoId: ids.repoId,
          userId: teammate,
          title: "Not mine",
          status: "closed",
          workStatus: "todo",
          createdAt: Date.now(),
          updatedAt: Date.now(),
          createdBy: teammate,
        });
      });
      const listed = await readBoard(asUser, ids.repoId);
      const plan = runAllPlan(listed, await asUser.query(api.auth.me, {}));
      expect(plan.owned.map((task) => task._id)).toEqual([mine]);
      expect(plan.skippedCount).toBe(1);
      const failed = await startAll(plan.owned, (task) => asUser.mutation(api.sessions.startExecution, { id: task._id }));
      expect(failed).toBe(0);
      const isRunning = (sessionId: Id<"sessions">) =>
        t.run((ctx) => hasActiveTaskRun(ctx.db, { _id: sessionId }));
      expect(await isRunning(mine)).toBe(true);
      expect(await isRunning(theirs)).toBe(false);
      expect(await startAll(plan.owned, (task) => asUser.mutation(api.sessions.startExecution, { id: task._id }))).toBe(1);
    },
    TIMEOUT_MS,
  );

  test(
    "a quick-task draft saved on the phone is listed on any device and becomes a To Do task on Create",
    async () => {
      const { t, ids, asUser } = await fixture();
      const draftId = await asUser.mutation(api.sessions.saveDraft, {
        repoId: ids.repoId,
        description: "Half an idea\nMore later",
        baseBranch: "staging",
      });
      await asUser.mutation(api.sessions.saveDraft, { id: draftId, repoId: ids.repoId, description: "Half an idea, v2\nMore later" });
      const drafts = await asUser.query(api.sessions.listDrafts, { repoId: ids.repoId });
      expect(drafts.map((draft) => draft.title)).toEqual(["Half an idea, v2"]);
      const listed = await readBoard(asUser, ids.repoId);
      expect(applyQuickTaskFilters(listed, QUICK_TASK_LIST_DEFAULTS, Date.now()).map((task) => task.title)).not.toContain(
        "Half an idea, v2",
      );
      await asUser.mutation(api.sessions.submitNewWork, { submit: { kind: "save" } as const, repoId: ids.repoId, draftId, prompt: "Whole idea", tags: ["ui"] });
      expect(await t.run((ctx) => ctx.db.get(draftId))).toMatchObject({ workStatus: "todo", title: "Whole idea" });
      expect(await asUser.query(api.sessions.listDrafts, { repoId: ids.repoId })).toEqual([]);
    },
    TIMEOUT_MS,
  );

  test(
    "a phone @mention and /skill go on the wire as the backend's own tokens, stored as sent on a reply and a new session",
    async () => {
      const { t, ids, asUser } = await fixture();
      const graceId = "k17grace00000000000000000000000g";
      const skillId = systemSkillTokenId("eva-capture");
      const message = tokenizeMentionText(
        "ask @Grace Hopper to /eva-capture",
        new Map([
          ["@Grace Hopper", graceId],
          ["/eva-capture", skillId],
        ]),
      );
      expect([...message.matchAll(MENTION_TOKEN_REGEX)].map((match) => [match[1], match[2]])).toEqual([
        ["Grace Hopper", graceId],
      ]);
      expect([...message.matchAll(SKILL_TOKEN_REGEX)].map((match) => [match[1], match[2]])).toEqual([
        ["eva-capture", skillId],
      ]);
      await asUser.mutation(api.chats.send, { timeZone: "UTC", target: ids.sessionId, message });
      expect(await sent(t, ids.chatId)).toEqual([expect.objectContaining({ content: message })]);
      const { sessionId } = await asUser.mutation(api.chats.start, { repoId: ids.repoId, prompt: message });
      const chat = await asUser.query(api.chats.get, { target: sessionId });
      if (!chat) throw new Error("no chat");
      expect(await sent(t, chat.parentId)).toEqual([expect.objectContaining({ content: message })]);
    },
    TIMEOUT_MS,
  );

  test(
    "the session menu renames, marks done and reopens a session, as the web row menu",
    async () => {
      const { t, ids, asUser } = await fixture();
      await t.run((ctx) => ctx.db.patch(ids.sessionId, { branchName: "eva/login", sandboxId: "sbx-1" }));
      const [row] = await asUser.query(api.mobile.listChats, {});
      expect(row).toMatchObject({
        repoId: ids.repoId,
        branchName: "eva/login",
        webPath: "/vvedantb/eva/sessions/42",
      });
      expect(await asUser.query(api.chats.get, { target: ids.sessionId })).toMatchObject({
        session: { id: ids.sessionId, title: "Fix the login bug", archived: false },
      });

      await asUser.mutation(api.sessions.update, { id: ids.sessionId, title: "Fix the sign-in bug" });
      expect((await asUser.query(api.mobile.listChats, {})).find((r) => r.sessionId === ids.sessionId)?.title).toBe(
        "Fix the sign-in bug",
      );

      await asUser.mutation(api.sessions.markDone, { id: ids.sessionId });
      const archived = await t.run((ctx) => ctx.db.get(ids.sessionId));
      expect(archived).toMatchObject({ archive: { archivedAt: expect.any(Number) }, status: "stopping" });
      expect((await asUser.query(api.mobile.listChats, {})).map((r) => r.sessionId)).not.toContain(ids.sessionId);
      expect((await asUser.query(api.mobile.listChats, { archived: true })).map((r) => r.sessionId)).toContain(
        ids.sessionId,
      );
      expect(await asUser.query(api.chats.get, { target: ids.sessionId })).toMatchObject({
        canReply: true,
        session: { archived: true },
      });

      await asUser.mutation(api.sessions.reopen, { id: ids.sessionId });
      expect((await asUser.query(api.mobile.listChats, {})).map((r) => r.sessionId)).toContain(ids.sessionId);

      await asUser.mutation(api.sessions.markDone, { id: ids.sessionId });
      await asUser.mutation(api.chats.send, { timeZone: "UTC", target: ids.sessionId, message: "one more thing" });
      expect(await t.run((ctx) => ctx.db.get(ids.sessionId))).not.toHaveProperty("archive");
    },
    TIMEOUT_MS,
  );

  test(
    "markDone refuses a session you cannot access",
    async () => {
      const { t, asUser } = await fixture();
      const strangerSessionId = await t.run(async (ctx) => {
        const strangerRepo = await ctx.db
          .query("githubRepos")
          .filter((q) => q.eq(q.field("owner"), "someone"))
          .unique();
        if (!strangerRepo?.connectedBy) throw new Error("fixture");
        return await ctx.db.insert("sessions", {
          repoId: strangerRepo._id,
          userId: strangerRepo.connectedBy,
          title: "Not yours",
          status: "closed",
          workStatus: "in_progress",
        });
      });
      await expect(asUser.mutation(api.sessions.markDone, { id: strangerSessionId })).rejects.toThrow();
      expect(await t.run((ctx) => ctx.db.get(strangerSessionId))).not.toHaveProperty("archive");
    },
    TIMEOUT_MS,
  );

  test(
    "projects.create titles the project from its prompt and plans in its coordinator chat, with no interview",
    async () => {
      const { t, ids, asUser } = await fixture();
      const offline = await asUser.mutation(api.projects.create, {
        repoId: ids.repoId,
        rawInput: "Offline drafts\nKeep a draft when the network drops.",
        baseBranch: "main",
        priority: "high",
      });
      const copy = await asUser.mutation(api.projects.create, {
        repoId: ids.repoId,
        rawInput: "Shorter onboarding copy.",
        baseBranch: "main",
      });
      const listed = await asUser.query(api.projects.list, { repoId: ids.repoId });
      const byId = new Map(listed.map((project) => [project._id, project]));
      expect(byId.get(offline)).toMatchObject({
        title: "Offline drafts",
        description: "Offline drafts\nKeep a draft when the network drops.",
        priority: "high",
        baseBranch: "main",
        userId: ids.userId,
      });
      expect(byId.get(copy)).toMatchObject({
        title: "Shorter onboarding copy.",
        description: "Shorter onboarding copy.",
      });
      expect(byId.get(offline)).not.toHaveProperty("phase");
      expect(byId.get(offline)).not.toHaveProperty("branchName");
      const numbers = await t.run(async (ctx) => [(await ctx.db.get(offline))?.numId, (await ctx.db.get(copy))?.numId]);
      expect(new Set(numbers).size).toBe(2);
      expect((await asUser.query(api.sessions.getOwnedWithSeed, { owner: { kind: "project", projectId: offline } }))?.session).toBeNull();
    },
    TIMEOUT_MS,
  );

  test(
    "projects.create with run sends the prompt once, as the first message in the coordinator chat",
    async () => {
      const { t, ids, asUser } = await fixture();
      const prompt = "Offline drafts\nKeep a draft when the network drops.";
      const projectId = await asUser.mutation(api.projects.create, { repoId: ids.repoId, rawInput: prompt, run: true });
      const chatId = await ownedChatId(asUser, { kind: "project", projectId });
      expect(await sent(t, chatId)).toEqual([{ content: prompt, model: DEFAULT_AI_MODEL, userId: ids.userId }]);
    },
    TIMEOUT_MS,
  );

  test(
    "a generated title replaces only the first-line title: a rename made first stays",
    async () => {
      const { t, ids, asUser } = await fixture();
      const { sessionId: kept } = await asUser.mutation(api.sessions.submitNewWork, { submit: { kind: "save" } as const, repoId: ids.repoId, prompt: "fix footer overlap" });
      const { sessionId: renamed } = await asUser.mutation(api.sessions.submitNewWork, { submit: { kind: "save" } as const, repoId: ids.repoId, prompt: "fix header overlap" });
      await asUser.mutation(api.sessions.updateWork, { id: renamed, title: "Header spacing" });
      const project = await asUser.mutation(api.projects.create, { repoId: ids.repoId, rawInput: "offline drafts" });
      await asUser.mutation(api.projects.update, { id: project, title: "Drafts offline" });
      await t.mutation(internal._shared.ownerTitle.applyGeneratedTitle, {
        owner: { kind: "work", sessionId: kept },
        fallbackTitle: "fix footer overlap",
        title: "Fix footer overlapping tab bar",
      });
      await t.mutation(internal._shared.ownerTitle.applyGeneratedTitle, {
        owner: { kind: "work", sessionId: renamed },
        fallbackTitle: "fix header overlap",
        title: "Fix header overlap",
      });
      await t.mutation(internal._shared.ownerTitle.applyGeneratedTitle, {
        owner: { kind: "project", projectId: project },
        fallbackTitle: "offline drafts",
        title: "Offline draft saving",
      });
      const titles = await t.run(async (ctx) => [
        (await ctx.db.get(kept))?.title,
        (await ctx.db.get(renamed))?.title,
        (await ctx.db.get(project))?.title,
      ]);
      expect(titles).toEqual(["Fix footer overlapping tab bar", "Header spacing", "Drafts offline"]);
    },
    TIMEOUT_MS,
  );

  test(
    "projects.create refuses a repo you cannot access",
    async () => {
      const { t, asUser } = await fixture();
      const strangerRepoId = await t.run(async (ctx) => {
        const repo = await ctx.db
          .query("githubRepos")
          .filter((q) => q.eq(q.field("owner"), "someone"))
          .unique();
        if (!repo) throw new Error("fixture");
        return repo._id;
      });
      await expect(
        asUser.mutation(api.projects.create, { repoId: strangerRepoId, rawInput: "Nope" }),
      ).rejects.toThrow();
      expect(await t.run((ctx) => ctx.db.query("projects").withIndex("by_repo_and_archived", (q) => q.eq("repoId", strangerRepoId).eq("archivedAt", undefined)).collect())).toEqual([]);
    },
    TIMEOUT_MS,
  );

  test("sessionMenuActions lists the web row menu in its order and groups, per list and view", () => {
    const pr = { branchName: "eva/login", prUrl: "https://github.com/vvedantb/eva/pull/1" };
    expect(sessionMenuActions({ archived: false, hideGit: false, ...pr })).toEqual([
      ["rename", "regenerateTitle", "fork", "copyTitle", "copyLink", "copyBranchName"],
      ["openPr", "sendForReview"],
      ["addToProject", "groupIntoProject"],
      ["markDone"],
    ]);
    expect(sessionMenuActions({ archived: false, hideGit: false, ...pr, prState: "open", hasUnpushedWork: true })).toEqual([
      ["rename", "regenerateTitle", "fork", "copyTitle", "copyLink", "copyBranchName"],
      ["commitPush", "openPr"],
      ["addToProject", "groupIntoProject"],
      ["markDone"],
    ]);
    expect(sessionMenuActions({ archived: true, hideGit: false, ...pr })).toEqual([
      ["rename", "regenerateTitle", "fork", "copyTitle", "copyLink", "copyBranchName"],
      ["openPr", "sendForReview"],
      ["reopen"],
    ]);
    expect(sessionMenuActions({ archived: false, hideGit: true, ...pr })).toEqual([
      ["rename", "regenerateTitle", "fork", "copyTitle", "copyLink"],
      ["addToProject", "groupIntoProject"],
      ["markDone"],
    ]);
    expect(sessionMenuActions({ archived: true, hideGit: true })).toEqual([
      ["rename", "regenerateTitle", "fork", "copyTitle", "copyLink"],
      ["reopen"],
    ]);
    const onComputer = { archived: false, hideGit: false, computerId: "computer", ...pr };
    expect(sessionMenuActions(onComputer)).toEqual([
      ["rename", "regenerateTitle", "fork", "copyTitle", "copyLink", "copyBranchName"],
      ["openPr", "sendForReview"],
      ["markDone"],
    ]);
    expect(sessionMenuActions({ ...onComputer, controlsComputer: true, prUrl: undefined })).toEqual([
      ["rename", "regenerateTitle", "copyTitle", "copyLink"],
      ["markDone"],
    ]);
  });

  test("mentionTokensToChipLinks marks each sent token as a chip link and leaves code as typed", () => {
    const graceId = "k17grace00000000000000000000000g";
    const skillId = systemSkillTokenId("eva-capture");
    const content = `ask @[Grace](${graceId}) to /[eva-capture](${skillId}), not \`@[Grace](${graceId})\``;
    const marked = mentionTokensToChipLinks(content);
    expect(marked).toBe(
      `ask [Grace](#mention:at:${graceId}) to [eva-capture](#mention:slash:${skillId}), not \`@[Grace](${graceId})\``,
    );
    expect(parseMentionChipHref(`#mention:slash:${skillId}`)).toEqual({ kind: "slash", id: skillId });
    expect(parseMentionChipHref("https://example.com")).toBeNull();
  });

  test("messageLinkHref aims a web path or URL at one message", () => {
    expect(messageLinkHref("/vvedantb/eva/sessions/42", "m1")).toBe("/vvedantb/eva/sessions/42?message=m1");
    expect(messageLinkHref("/vvedantb/eva/sessions/42?chat=2", "m1")).toBe(
      "/vvedantb/eva/sessions/42?chat=2&message=m1",
    );
    expect(messageLinkHref("https://eva.dev/a?message=old", "m2")).toBe("https://eva.dev/a?message=m2");
  });
});
