import { convexTest } from "convex-test";
import { afterEach, beforeEach, describe, expect, test, vi } from "bun:test";
import { api, internal } from "../convex/_generated/api";
import schema from "../convex/schema";
import { DEFAULT_AI_MODEL } from "../convex/validators";
import { openSessionChatTurn } from "../convex/_chat/turnStore";
import { insertWorkSession } from "../convex/_sessions/work";
import { findMainChat } from "../convex/_sessionChats/helpers";
import { readBoard } from "./_helpers/board";
import { modules } from "./_helpers/convexModules";

const TIMEOUT_MS = 30_000;
const CLERK_ID = "clerk|quick-task-sessions";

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
    const repo = await ctx.db.get(repoId);
    if (!repo) throw new Error("repo not stored");
    const session = await insertWorkSession(ctx, {
      repo,
      createdBy: userId,
      title: "Quick task",
      workStatus: "todo",
    });
    const chat = await findMainChat(ctx.db, session._id);
    if (!chat) throw new Error("main chat missing");
    return { userId, repoId, sessionId: session._id, chatId: chat._id };
  });
  return { t, asUser: t.withIdentity({ subject: CLERK_ID }), ...ids };
}

describe("work on the Board is one session row", () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  test(
    "new work is one closed session with its own number, listed on the Board",
    async () => {
      const f = await fixture();
      const [created] = await f.asUser.mutation(api.sessions.createBatch, {
        repoId: f.repoId,
        tasks: [{ title: "Second" }],
      });
      const rows = await f.t.run((ctx) =>
        ctx.db
          .query("sessions")
          .withIndex("by_repo", (q) => q.eq("repoId", f.repoId))
          .collect(),
      );
      expect(rows).toHaveLength(2);
      expect(new Set(rows.map((row) => row.numId)).size).toBe(2);
      expect(rows.every((row) => row.status === "closed")).toBe(true);
      const board = await readBoard(f.asUser, f.repoId);
      expect(board.map((row) => row._id).sort()).toEqual([f.sessionId, created].sort());
      expect(board.every((row) => row.workStatus === "todo")).toBe(true);
    },
    TIMEOUT_MS,
  );

  test(
    "moving work that never ran to another repo gives it that repo's next number",
    async () => {
      const f = await fixture();
      const otherRepoId = await f.t.run(async (ctx) => {
        const repoId = await ctx.db.insert("githubRepos", {
          owner: "vvedantb",
          name: "other",
          installationId: 1,
          connectedBy: f.userId,
        });
        await ctx.db.insert("repoEntityCounters", {
          repoId,
          entityType: "sessions",
          nextNumId: 7,
        });
        return repoId;
      });
      await f.asUser.mutation(api.sessions.updateWork, {
        id: f.sessionId,
        repoId: otherRepoId,
      });
      const [moved, chat] = await f.t.run((ctx) =>
        Promise.all([ctx.db.get(f.sessionId), ctx.db.get(f.chatId)]),
      );
      expect(moved?.numId).toBe(7);
      expect(moved?.repoId).toBe(otherRepoId);
      expect(chat?.repoId).toBe(otherRepoId);
    },
    TIMEOUT_MS,
  );

  test(
    "a chat message sent while the run is open queues behind the run",
    async () => {
      const f = await fixture();
      const { sessionId, chatId } = f;
      await f.t.run((ctx) =>
        openSessionChatTurn(ctx, {
          chatId,
          sessionId,
          streamingEntityId: String(chatId),
          model: DEFAULT_AI_MODEL,
          repoId: f.repoId,
          taskRun: { mode: "implementation" },
        }),
      );

      const delivered = await f.t.mutation(
        internal._sessions.execution.sendFromMcp,
        {
          clerkUserId: CLERK_ID,
          chatId,
          message: "follow-up",
          model: DEFAULT_AI_MODEL,
          sentViaOrchestrator: false,
        },
      );
      expect(delivered).toBe("queued");
      const queued = await f.t.run((ctx) =>
        ctx.db
          .query("queuedMessages")
          .withIndex("by_parent_and_order", (q) => q.eq("parentId", chatId))
          .collect(),
      );
      expect(queued.map((row) => row.content)).toEqual(["follow-up"]);
    },
    TIMEOUT_MS,
  );
});
