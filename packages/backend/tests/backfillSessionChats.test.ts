import { convexTest } from "convex-test";
import { afterEach, describe, expect, test, vi } from "bun:test";
import { internal } from "../convex/_generated/api";
import type { Id } from "../convex/_generated/dataModel";
import schema from "../convex/schema";
import { ensureMainChat } from "../convex/_sessionChats/helpers";
import { modules } from "./_helpers/convexModules";
import { insertStandaloneSession } from "./_helpers/sessions";

const TIMEOUT_MS = 30_000;

const BIG_CONTENT = "x".repeat(900_000);
const HEAVY_MESSAGES = 6;

async function fixture() {
  const t = convexTest(schema, modules);
  const ids = await t.run(async (ctx) => {
    const userId = await ctx.db.insert("users", { clerkId: "clerk|backfill" });
    const repoId = await ctx.db.insert("githubRepos", {
      owner: "vvedantb",
      name: "eva",
      installationId: 1,
      connectedBy: userId,
    });
    const insertSession = async (title: string, messages: number) => {
      const sessionId = await insertStandaloneSession(ctx.db, {
        repoId,
        userId,
        title,
        status: "active",
      });
      for (let i = 0; i < messages; i += 1) {
        await ctx.db.insert("messages", {
          parentId: sessionId,
          role: i % 2 === 0 ? "user" : "assistant",
          content: BIG_CONTENT,
          timestamp: i,
        });
      }
      await ctx.db.insert("queuedMessages", {
        parentId: sessionId,
        content: "queued",
        userId,
        createdAt: 1,
      });
      return sessionId;
    };
    const lightSessionId = await insertSession("Light", 2);
    const heavySessionId = await insertSession("Heavy", HEAVY_MESSAGES);
    return { lightSessionId, heavySessionId };
  });

  const transcriptState = (sessionId: Id<"sessions">) =>
    t.run(async (ctx) => {
      const chats = await ctx.db
        .query("sessionChats")
        .withIndex("by_session", (q) => q.eq("sessionId", sessionId))
        .collect();
      const legacyMessages = await ctx.db
        .query("messages")
        .withIndex("by_parent", (q) => q.eq("parentId", sessionId))
        .collect();
      const mainChat = chats[0];
      const chatMessages =
        mainChat === undefined
          ? []
          : await ctx.db
              .query("messages")
              .withIndex("by_parent", (q) => q.eq("parentId", mainChat._id))
              .collect();
      const legacyQueued = await ctx.db
        .query("queuedMessages")
        .withIndex("by_parent_and_order", (q) => q.eq("parentId", sessionId))
        .collect();
      return {
        chats: chats.length,
        legacyMessages: legacyMessages.length,
        chatMessages: chatMessages.length,
        legacyQueued: legacyQueued.length,
      };
    });

  return { t, ...ids, transcriptState };
}

afterEach(() => {
  vi.useRealTimers();
});

describe("backfillSessionChats", () => {
  test("only an identical, settled copy of a main chat roster can be compacted", async () => {
    const { t, lightSessionId: sessionId } = await fixture();
    const agents = [{ toolUseId: "a", status: "completed", startedAt: 1, settledAt: 2 }];
    const compact = () => t.mutation(internal._migrations.backfillSessionChats.compactSessionRoster, { sessionId });
    const sessionAgents = async () => (await t.run(({ db }) => db.get(sessionId)))?.backgroundAgents;
    await t.run(({ db }) => db.patch(sessionId, { backgroundAgents: agents }));
    expect(await compact()).toBe(false);
    const chat = await t.run(async ctx => {
      const session = await ctx.db.get(sessionId);
      if (!session) throw new Error("Missing session");
      return ensureMainChat(ctx, session);
    });
    expect(chat.backgroundAgents).toEqual(agents);
    expect(await sessionAgents()).toBeUndefined();
    await t.run(({ db }) => db.patch(sessionId, { backgroundAgents: [] }));
    expect(await compact()).toBe(false);
    expect(await sessionAgents()).toEqual([]);
    const running = [{ toolUseId: "b", status: "running", startedAt: 3 }];
    await t.run(async ({ db }) => {
      await db.patch(chat._id, { backgroundAgents: running });
      await db.patch(sessionId, { backgroundAgents: running });
    });
    expect(await compact()).toBe(false);
    expect(await sessionAgents()).toEqual(running);
    const agentRosterId = await t.run(async ({ db }) => {
      const id = await db.insert("chatAgentRosters", { agents });
      await db.patch(chat._id, { backgroundAgents: undefined, agentRosterId: id });
      await db.patch(sessionId, { backgroundAgents: agents });
      return id;
    });
    expect(await compact()).toBe(true);
    expect(await compact()).toBe(false);
    expect(await sessionAgents()).toBeUndefined();
    expect((await t.run(({ db }) => db.get(agentRosterId)))?.agents).toEqual(agents);
  });

  test(
    "one step moves a bounded page of a heavy transcript",
    async () => {
      const f = await fixture();
      const done = await f.t.mutation(
        internal._migrations.backfillSessionChats.backfillSessionStep,
        { sessionId: f.heavySessionId },
      );
      expect(done).toBe(false);
      const state = await f.transcriptState(f.heavySessionId);
      expect(state.chats).toBe(1);
      expect(state.chatMessages).toBeGreaterThan(0);
      expect(state.legacyMessages).toBeGreaterThan(0);
    },
    TIMEOUT_MS,
  );

  test(
    "migrates every session, and a rerun is a no-op",
    async () => {
      const f = await fixture();
      const first = await f.t.action(
        internal._migrations.backfillSessionChats.backfillSessionChats,
        {},
      );
      expect(first).toEqual({ processed: 2, failed: 0, done: true });

      const expected: Array<[Id<"sessions">, number]> = [
        [f.lightSessionId, 2],
        [f.heavySessionId, HEAVY_MESSAGES],
      ];
      for (const [sessionId, messages] of expected) {
        expect(await f.transcriptState(sessionId)).toEqual({
          chats: 1,
          legacyMessages: 0,
          chatMessages: messages,
          legacyQueued: 0,
        });
      }

      const rerun = await f.t.action(
        internal._migrations.backfillSessionChats.backfillSessionChats,
        {},
      );
      expect(rerun).toEqual({ processed: 2, failed: 0, done: true });
      expect((await f.transcriptState(f.heavySessionId)).chats).toBe(1);
    },
    TIMEOUT_MS,
  );

  test(
    "ensureMainChat moves the rest of a heavy transcript in later mutations",
    async () => {
      vi.useFakeTimers();
      const f = await fixture();
      await f.t.run(async (ctx) => {
        const session = await ctx.db.get(f.heavySessionId);
        if (!session) throw new Error("missing session");
        await ensureMainChat(ctx, session);
      });
      expect(
        (await f.transcriptState(f.heavySessionId)).legacyMessages,
      ).toBeGreaterThan(0);

      await f.t.finishAllScheduledFunctions(vi.runAllTimers);
      expect(await f.transcriptState(f.heavySessionId)).toMatchObject({
        chats: 1,
        legacyMessages: 0,
        chatMessages: HEAVY_MESSAGES,
        legacyQueued: 0,
      });
    },
    TIMEOUT_MS,
  );
});
