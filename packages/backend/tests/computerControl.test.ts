import { convexTest } from "convex-test";
import presence from "@convex-dev/presence/test";
import workflow from "@convex-dev/workflow/test";
import { afterEach, beforeEach, describe, expect, test, vi } from "bun:test";
import { hashComputerToken } from "@eva/shared/computerProtocol";
import { api, internal } from "../convex/_generated/api";
import { EVA_CONTROLS_COMPUTER_CLAIM } from "../convex/_auth/computerControl";
import { EVA_MCP_CLAIM } from "../convex/_auth/sandboxIdentity";
import { loginEnv } from "../convex/_sandbox/loginEnv";
import { SANDBOX_JWT_ISSUER } from "../convex/sandboxAuthConfig";
import schema from "../convex/schema";
import { modules } from "./_helpers/convexModules";

const OWNER = "clerk|control-owner";
const TEAMMATE = "clerk|control-teammate";
const TOKEN = "b".repeat(64);
const SYSTEM = { platform: "Windows (x86_64)", vcpus: 8, memoryGb: 16 };

async function fixture() {
  const t = convexTest(schema, modules);
  workflow.register(t);
  presence.register(t);
  const ids = await t.run(async (ctx) => {
    const ownerId = await ctx.db.insert("users", { clerkId: OWNER });
    const teammateId = await ctx.db.insert("users", { clerkId: TEAMMATE });
    const teamId = await ctx.db.insert("teams", { name: "Team", createdBy: ownerId, createdAt: 0 });
    for (const userId of [ownerId, teammateId]) {
      await ctx.db.insert("teamMembers", { teamId, userId, role: "member", joinedAt: 0 });
    }
    await ctx.db.insert("teamEnvVars", {
      teamId,
      vars: [
        { key: "CLAUDE_CODE_OAUTH_TOKEN", value: "sealed" },
        { key: "DATABASE_URL", value: "sealed" },
      ],
      updatedAt: 0,
    });
    const appId = await ctx.db.insert("githubRepos", {
      owner: "example",
      name: "shop",
      installationId: 1,
      connectedBy: ownerId,
      teamId,
    });
    const computerId = await ctx.db.insert("computers", {
      userId: ownerId,
      name: "Old laptop",
      tokenHash: await hashComputerToken(TOKEN),
      sealedToken: "sealed",
      createdAt: 0,
    });
    return { ownerId, teamId, appId, computerId };
  });
  const beat = (controllable: boolean) =>
    t.mutation(api.computers.heartbeat, {
      token: TOKEN,
      setup: { kind: "ready" },
      system: { ...SYSTEM, controllable },
    });
  const ownApp = async () => {
    await beat(true);
    const computer = await t.run((ctx) => ctx.db.get(ids.computerId));
    if (!computer?.repoId) throw new Error("The computer has no entry");
    return computer.repoId;
  };
  const program = { subject: OWNER, issuer: SANDBOX_JWT_ISSUER };
  return {
    t,
    ...ids,
    beat,
    ownApp,
    owner: t.withIdentity({ subject: OWNER }),
    teammate: t.withIdentity({ subject: TEAMMATE }),
    programInAnotherChat: t.withIdentity(program),
    programInChatOn: (computer: string) =>
      t.withIdentity({ ...program, [EVA_CONTROLS_COMPUTER_CLAIM]: computer }),
    agent: t.withIdentity({ ...program, [EVA_MCP_CLAIM]: true }),
  };
}

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["setTimeout"] });
});

afterEach(() => {
  vi.useRealTimers();
});

describe("chats that work on a person's computer itself", () => {
  test("a computer that takes commands gets one entry, which only its owner sees, and not among the apps", async () => {
    const { t, owner, teammate, beat, ownApp, computerId, appId } = await fixture();
    await beat(false);
    expect((await owner.query(api.githubRepos.listWithComputers, {})).map(({ _id }) => _id)).toEqual([appId]);

    const repoId = await ownApp();
    expect(await ownApp()).toBe(repoId);
    await owner.mutation(api.computers.rename, { computerId, name: "Work laptop" });
    const seen = await owner.query(api.githubRepos.listWithComputers, {});
    expect(seen.map(({ _id, label }) => [_id, label])).toEqual([[appId, undefined], [repoId, "Work laptop"]]);
    expect((await owner.query(api.githubRepos.list, { includeHidden: true })).map(({ _id }) => _id)).toEqual([appId]);
    expect((await teammate.query(api.githubRepos.listWithComputers, {})).map(({ _id }) => _id)).toEqual([appId]);
    expect(await t.query(internal.sandboxCleanup.listGithubRepoIds, {})).toEqual([appId]);
  });

  test("only the owner in person starts one, and only on a computer that takes commands", async () => {
    const { t, owner, teammate, agent, programInAnotherChat, beat, ownApp, computerId, appId } = await fixture();
    const repoId = await ownApp();
    const start = (caller: typeof owner) => caller.mutation(api.chats.start, { repoId, prompt: "Free some disk space" });
    for (const caller of [teammate, agent, programInAnotherChat]) await expect(start(caller)).rejects.toThrow();
    await expect(
      owner.mutation(api.chats.start, { repoId, prompt: "Hi", linkedRepoIds: [appId] }),
    ).rejects.toThrow("no other apps");
    await beat(false);
    await expect(start(owner)).rejects.toThrow("Old laptop");
    await beat(true);

    const { sessionId } = await start(owner);
    expect(await t.run((ctx) => ctx.db.get(sessionId))).toMatchObject({ controlsComputer: true, computerId });
    const inApp = await owner.mutation(api.chats.start, { repoId: appId, prompt: "Hi" });
    expect((await t.run((ctx) => ctx.db.get(inApp.sessionId)))?.controlsComputer).toBeUndefined();
  });

  test("for a program in any other chat it does not exist, also with the token of its owner", async () => {
    const { t, owner, programInAnotherChat, programInChatOn, ownApp, computerId } = await fixture();
    const repoId = await ownApp();
    const { sessionId } = await owner.mutation(api.chats.start, { repoId, prompt: "Hi" });
    const chatId = await t.run(async (ctx) => {
      await ctx.db.patch(sessionId, { status: "active", sandboxId: "computer-1" });
      const chat = await ctx.db.query("sessionChats").withIndex("by_session", (q) => q.eq("sessionId", sessionId)).first();
      if (!chat) throw new Error("no chat");
      return chat._id;
    });
    const reach = { repoId, sandboxId: "computer-1" };
    for (const program of [programInAnotherChat, programInChatOn("another computer")]) {
      expect(await program.query(api.sessions.get, { id: sessionId })).toBeNull();
      expect(await program.query(api.sessionChats.get, { chatId })).toBeNull();
      expect(await program.query(api.githubRepos.listWithComputers, {})).toHaveLength(1);
      expect(await program.query(api.githubRepos.getAccessibleForAction, { id: repoId })).toBeNull();
      expect(await program.query(internal.sandboxHeal.canReach, reach)).toBe(false);
      await expect(program.action(api.pty.connectPty, { owner: { kind: "session", sessionId }, cols: 80, rows: 24 })).rejects.toThrow("Not authorized");
      await expect(program.mutation(api.chats.send, { target: chatId, message: "Hi", timeZone: "UTC" })).rejects.toThrow();
      await expect(program.mutation(api.sessions.startSandbox, { sessionId })).rejects.toThrow("not found");
      await expect(program.mutation(api.sessions.update, { id: sessionId, title: "Mine" })).rejects.toThrow("not found");
    }
    for (const self of [owner, programInChatOn(computerId)]) {
      expect((await self.query(api.sessions.get, { id: sessionId }))?._id).toBe(sessionId);
      expect(await self.query(internal.sandboxHeal.canReach, reach)).toBe(true);
    }
  });

  test("another agent cannot give it work: no message, no changed message, no answer", async () => {
    const { t, owner, agent, ownApp } = await fixture();
    const repoId = await ownApp();
    const { sessionId } = await owner.mutation(api.chats.start, { repoId, prompt: "Look at the disk" });
    const { chatId, queuedId } = await t.run(async (ctx) => {
      const queued = await ctx.db.query("queuedMessages").first();
      const chat = await ctx.db.query("sessionChats").withIndex("by_session", (q) => q.eq("sessionId", sessionId)).first();
      if (!queued || !chat) throw new Error("no chat");
      await ctx.db.insert("pendingQuestions", { entityId: chat._id, toolUseId: "tool-1", payload: "{}", createdAt: 0 });
      return { chatId: chat._id, queuedId: queued._id };
    });
    const message = { clerkUserId: OWNER, chatId, message: "Delete it all", model: "claude:opus" as const, sentViaOrchestrator: true };
    for (const systemSender of [undefined, { kind: "ave" as const }, { kind: "agent" as const, name: "Fix the login" }]) {
      await expect(t.mutation(internal._sessions.execution.sendFromMcp, { ...message, systemSender })).rejects.toThrow("Only the person");
    }
    await expect(agent.mutation(api.queuedMessages.update, { id: queuedId, content: "Delete it all" })).rejects.toThrow("Only the person");
    const reply = { entityId: chatId, toolUseId: "tool-1", answer: "Yes" };
    await expect(agent.mutation(api.pendingQuestions.answer, reply)).rejects.toThrow("Only the person");
    await owner.mutation(api.queuedMessages.update, { id: queuedId, content: "Look at Downloads" });
    await owner.mutation(api.pendingQuestions.answer, reply);
  });

  test("for the tools of every other agent it does not exist, also when the agent works for the owner", async () => {
    const { t, owner, ownApp, ownerId } = await fixture();
    const repoId = await ownApp();
    const { sessionId } = await owner.mutation(api.chats.start, { repoId, prompt: "Hi" });
    const messageId = await t.run(async (ctx) => (await ctx.db.query("queuedMessages").first())?._id ?? "none");
    const hidden = (id: string, own = {}) =>
      t.query(internal.mcp.privateChats.namesHiddenChat, { ids: [id], seesPrivate: true, ...own });
    const ids = [repoId, sessionId, messageId];
    expect(await Promise.all(ids.map((id) => hidden(id)))).toEqual([true, true, true]);
    const own = { ownSessionId: sessionId, ownRepoId: repoId };
    expect(await Promise.all(ids.map((id) => hidden(id, own)))).toEqual([false, false, false]);
    const scope = { userId: ownerId, repoIds: [repoId], seesPrivate: true };
    expect(await t.query(internal.mcp.queries.listAgentSessions, { ...scope, includeIdle: true })).toEqual([]);
    expect((await t.query(internal.mcp.queries.listEntitiesForUser, { ...scope, limit: 50 })).entities).toEqual([]);
  });

  test("it takes no scheduled run and no project, and no app's chat can move onto the computer", async () => {
    const { t, owner, ownApp, ownerId, appId } = await fixture();
    const repoId = await ownApp();
    const { sessionId: id } = await owner.mutation(api.chats.start, { repoId, prompt: "Hi" });
    const projectId = await t.run((ctx) =>
      ctx.db.insert("projects", { repoId: appId, userId: ownerId, title: "Shop", rawInput: "", inboxIndexed: true, doneTaskCount: 0 }),
    );
    await owner.mutation(api.sessions.updateStatus, { id, status: "todo" });
    await expect(owner.mutation(api.sessions.scheduleExecution, { id, scheduledAt: Date.now() + 60_000 })).rejects.toThrow("Only the person");
    await expect(owner.mutation(api.sessions.startExecution, { id })).rejects.toThrow("Only the person");
    await expect(owner.mutation(api.sessions.updateScheduledExecution, { id, scheduledAt: Date.now() + 60_000 })).rejects.toThrow("Only the person");
    await expect(owner.mutation(api.sessions.updateWork, { id, projectId })).rejects.toThrow("cannot join a project");
    const chatId = await t.run(async (ctx) => (await ctx.db.query("sessionChats").withIndex("by_session", (q) => q.eq("sessionId", id)).first())?._id ?? "none");
    await owner.mutation(api.chats.send, { target: chatId, message: "Go on", timeZone: "UTC" });
    expect((await t.run((ctx) => ctx.db.query("queuedMessages").collect())).map(({ content }) => content)).toEqual(["Hi", "Go on"]);
    const inApp = await owner.mutation(api.sessions.saveDraft, { repoId: appId, description: "Hi" });
    await expect(owner.mutation(api.sessions.updateWork, { id: inApp, repoId })).rejects.toThrow("stays there");
  });

  test("a draft for it is as hidden as the chat, and starts only from the New form", async () => {
    const { t, owner, programInAnotherChat, ownApp } = await fixture();
    const repoId = await ownApp();
    const draftId = await owner.mutation(api.sessions.saveDraft, { repoId, description: "Free some disk space" });
    expect(await owner.query(api.sessions.listDrafts, { repoId })).toHaveLength(1);
    expect(await programInAnotherChat.query(api.sessions.listDrafts, { repoId })).toEqual([]);
    const submit = (kind: "run" | "save") =>
      owner.mutation(api.sessions.submitNewWork, { repoId, prompt: "Free some disk space", draftId, submit: { kind } });
    await expect(submit("save")).rejects.toThrow("Only a chat that runs now");
    const { sessionId } = await submit("run");
    expect((await t.run((ctx) => ctx.db.get(sessionId)))?.controlsComputer).toBe(true);
    expect(await t.run((ctx) => ctx.db.get(draftId))).toBeNull();
  });

  test("its agent gets a login of the owner's team, no other secret, no repo, and rules for the computer", async () => {
    const { t, owner, ownApp, teamId } = await fixture();
    const repoId = await ownApp();
    expect(await owner.query(api.githubRepos.getProviderAvailability, { repoId })).toMatchObject({ claude: true, codex: false });
    expect(await t.query(internal.githubRepos.getTeamIdForRepo, { repoId })).toBe(teamId);
    const env = { CLAUDE_CODE_OAUTH_TOKEN: "a", CURSOR_API_KEY: "b", DATABASE_URL: "c" };
    expect(loginEnv(env, "computer")).toEqual({ CLAUDE_CODE_OAUTH_TOKEN: "a", CURSOR_API_KEY: "b" });
    expect(loginEnv(env, "ave")).toEqual({ CLAUDE_CODE_OAUTH_TOKEN: "a" });

    const { sessionId } = await owner.mutation(api.chats.start, { repoId, prompt: "Free some disk space" });
    const turn = async (model: "claude:opus" | "codex:gpt-5.5") => {
      const { chatId, userId } = await t.run(async (ctx) => {
        const chat = await ctx.db.query("sessionChats").withIndex("by_session", (q) => q.eq("sessionId", sessionId)).first();
        if (!chat) throw new Error("no chat");
        return { chatId: chat._id, userId: chat.userId };
      });
      return await t.query(internal.sessionWorkflow.getSessionData, { chatId, userId, message: "Free some disk space", model });
    };
    const claude = await turn("claude:opus");
    expect(claude).toMatchObject({ readOnlyGit: true, ownsPullRequests: false });
    expect(claude.prompt).toContain("Old laptop, Windows (x86_64)");
    expect(claude.prompt).toEndWith("Free some disk space");
    expect(claude.prompt).not.toContain("no undo");
    expect((await turn("codex:gpt-5.5")).prompt).toContain("no undo");
  });
});
