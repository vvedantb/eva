import { convexTest } from "convex-test";
import workflow from "@convex-dev/workflow/test";
import { afterEach, beforeEach, describe, expect, mock, test, vi } from "bun:test";
import { api, internal } from "../convex/_generated/api";
import type { Id } from "../convex/_generated/dataModel";
import schema from "../convex/schema";
import { DEFAULT_AI_MODEL } from "../convex/validators";
import { PEOPLE_SAID_HEADING } from "../convex/_sessions/quietMessages";
import { EVA_MENTION_ID } from "@eva/shared";
import { modules } from "./_helpers/convexModules";

mock.module("../convex/_mentions/extractMentionedUserIds", () => ({
  extractMentionedUserIds: (
    ctx: { db: { normalizeId: (table: "users", id: string) => Id<"users"> | null } },
    content: string,
  ) => {
    const ids: Id<"users">[] = [];
    for (const match of content.matchAll(/@\[[^\]]+\]\(([^)]+)\)/g)) {
      const userId = ctx.db.normalizeId("users", match[1] ?? "");
      if (userId && !ids.includes(userId)) ids.push(userId);
    }
    return ids;
  },
}));

const TIMEOUT_MS = 30_000;
const AUTHOR = "clerk|quiet-author";
const TEAMMATE = "clerk|quiet-teammate";
const OUTSIDER = "clerk|quiet-outsider";
const EVA = `@[Eva](${EVA_MENTION_ID})`;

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
    const now = Date.now();
    const authorId = await ctx.db.insert("users", {
      clerkId: AUTHOR,
      fullName: "Ana Author",
    });
    const teammateId = await ctx.db.insert("users", {
      clerkId: TEAMMATE,
      fullName: "Tom Mate",
    });
    const outsiderId = await ctx.db.insert("users", {
      clerkId: OUTSIDER,
      fullName: "Olga Outside",
    });
    const teamId = await ctx.db.insert("teams", {
      name: "Eva",
      createdBy: authorId,
      createdAt: now,
    });
    for (const userId of [authorId, teammateId]) {
      await ctx.db.insert("teamMembers", {
        teamId,
        userId,
        role: "member",
        joinedAt: now,
      });
    }
    const repoId = await ctx.db.insert("githubRepos", {
      owner: "vvedantb",
      name: "eva",
      installationId: 1,
      connectedBy: authorId,
      teamId,
    });
    const sessionId = await ctx.db.insert("sessions", {
      workStatus: "in_progress",
      repoId,
      userId: authorId,
      createdBy: authorId,
      title: "Login fix",
      status: "active",
      sandboxId: "sbx-quiet",
    });
    const chatId = await ctx.db.insert("sessionChats", {
      sessionId,
      repoId,
      userId: authorId,
    });
    return { authorId, teammateId, outsiderId, sessionId, chatId };
  });
  return { t, author: t.withIdentity({ subject: AUTHOR }), ...ids };
}

type Fixture = Awaited<ReturnType<typeof fixture>>;

const mention = (name: string, id: Id<"users">) => `@[${name}](${id})`;

function send(f: Fixture, message: string) {
  return f.author.mutation(api.chats.send, {
    timeZone: "UTC",
    target: f.chatId,
    message,
  });
}

const chatState = (f: Fixture) =>
  f.t.run(async (ctx) => {
    const messages = await ctx.db
      .query("messages")
      .withIndex("by_parent", (q) => q.eq("parentId", f.chatId))
      .collect();
    const queued = await ctx.db
      .query("queuedMessages")
      .withIndex("by_parent_and_created", (q) => q.eq("parentId", f.chatId))
      .collect();
    const turns = await ctx.db
      .query("turns")
      .withIndex("by_entity_open", (q) => q.eq("entityId", f.chatId))
      .collect();
    return {
      quiet: messages.filter((m) => m.quiet === true).length,
      assistants: messages.filter((m) => m.role === "assistant").length,
      queued: queued.length,
      turns: turns.length,
    };
  });

const mentionsFor = (f: Fixture, userId: Id<"users">) =>
  f.t.run(async (ctx) =>
    (
      await ctx.db
        .query("notifications")
        .withIndex("by_user", (q) => q.eq("userId", userId))
        .collect()
    ).filter((row) => row.type === "mention"),
  );

describe("a mention between people in a session chat", () => {
  test(
    "a teammate-only mention starts no turn and notifies them; the next woken turn reads it",
    async () => {
      const f = await fixture();
      await send(f, `${mention("Tom Mate", f.teammateId)} can you check the copy?`);
      expect(await chatState(f)).toEqual({
        quiet: 1,
        assistants: 0,
        queued: 0,
        turns: 0,
      });
      const notified = await mentionsFor(f, f.teammateId);
      expect(notified).toHaveLength(1);

      await send(f, `${EVA} do what Tom says`);
      expect(await chatState(f)).toMatchObject({ quiet: 1, assistants: 1, turns: 1 });
      const { prompt } = await f.author.mutation(api.sessionWorkflow.claimPendingTurn, {
        chatId: f.chatId,
        model: DEFAULT_AI_MODEL,
      });
      if (!prompt) throw new Error("Expected a daemon turn");
      expect(prompt).toContain(PEOPLE_SAID_HEADING);
      expect(prompt).toContain("Ana Author, ");
      expect(prompt).toContain("can you check the copy?");
      expect(prompt).toMatch(/Ana Author, \d{4}-\d{2}-\d{2} \d{2}:\d{2} UTC:/);
      expect(prompt.indexOf(PEOPLE_SAID_HEADING)).toBeLessThan(
        prompt.indexOf("do what Tom says"),
      );
    },
    TIMEOUT_MS,
  );

  test(
    "no mention, @Eva with a teammate, a self mention, a non-member mention and an agent's MCP send all run",
    async () => {
      for (const message of [
        () => "fix the login button",
        (f: Fixture) => `${EVA} ${mention("Tom Mate", f.teammateId)} reviews`,
        (f: Fixture) => `${mention("Ana Author", f.authorId)} note to self`,
        (f: Fixture) => `${mention("Olga Outside", f.outsiderId)} look`,
      ]) {
        const f = await fixture();
        await send(f, message(f));
        expect(await chatState(f)).toMatchObject({ quiet: 0, turns: 1 });
      }
      const g = await fixture();
      expect(
        await g.t.mutation(internal._sessions.execution.sendFromMcp, {
          clerkUserId: AUTHOR,
          chatId: g.chatId,
          message: `${mention("Tom Mate", g.teammateId)} please review`,
          model: DEFAULT_AI_MODEL,
          sentViaOrchestrator: false,
        }),
      ).toBe("started");
      expect(await chatState(g)).toMatchObject({ quiet: 0, turns: 1 });
    },
    TIMEOUT_MS,
  );

  test(
    "a quiet message does not reopen a Done session",
    async () => {
      const f = await fixture();
      await f.t.run((ctx) =>
        ctx.db.patch(f.sessionId, { archive: { archivedAt: Date.now() } }),
      );
      await send(f, `${mention("Tom Mate", f.teammateId)} FYI`);
      const session = await f.t.run((ctx) => ctx.db.get(f.sessionId));
      expect(session?.archive).toBeDefined();
      expect(await chatState(f)).toMatchObject({ quiet: 1, turns: 0 });
    },
    TIMEOUT_MS,
  );
});
