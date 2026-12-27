import { convexTest } from "convex-test";
import workflow from "@convex-dev/workflow/test";
import { afterEach, beforeEach, describe, expect, mock, test, vi } from "bun:test";
import { api, internal } from "../convex/_generated/api";
import type { Id } from "../convex/_generated/dataModel";
import schema from "../convex/schema";
import { DEFAULT_AI_MODEL } from "../convex/validators";
import {
  chatMessageRoute,
  EVA_MENTION_ID,
  expectedChatMessageRoute,
  mentionsEva,
  projectChatStage,
} from "@eva/shared";
import { PEOPLE_SAID_HEADING } from "../convex/_sessions/quietMessages";
import { modules } from "./_helpers/convexModules";
import { insertStandaloneSession } from "./_helpers/sessions";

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
const AUTHOR = "clerk|routing-author";
const TEAMMATE = "clerk|routing-teammate";

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["setTimeout"] });
});
afterEach(() => {
  vi.useRealTimers();
});

const SESSION = { kind: "session" } as const;
const GROUP = { kind: "project", stage: "group" } as const;

describe("chatMessageRoute", () => {
  test("a session chat is quiet only for teammates; @Eva always wakes", () => {
    expect(
      chatMessageRoute({ surface: SESSION, mentionsEva: false, mentionedPeople: 0 }),
    ).toBe("wake");
    expect(
      chatMessageRoute({ surface: SESSION, mentionsEva: false, mentionedPeople: 2 }),
    ).toBe("quiet");
    expect(
      chatMessageRoute({ surface: SESSION, mentionsEva: true, mentionedPeople: 1 }),
    ).toBe("wake");
    expect(mentionsEva(`hi @[Eva](${EVA_MENTION_ID})`)).toBe(true);
    expect(mentionsEva("hi Eva")).toBe(false);
  });

  test("a group project chat wakes only on @Eva; a one-on-one, new or answering chat follows the session rule", () => {
    expect(
      chatMessageRoute({ surface: GROUP, mentionsEva: false, mentionedPeople: 0 }),
    ).toBe("quiet");
    expect(
      chatMessageRoute({ surface: GROUP, mentionsEva: true, mentionedPeople: 0 }),
    ).toBe("wake");
    for (const stage of ["new", "answering", "oneOnOne"] as const) {
      const surface = { kind: "project", stage } as const;
      expect(
        chatMessageRoute({ surface, mentionsEva: false, mentionedPeople: 0 }),
      ).toBe("wake");
      expect(
        chatMessageRoute({ surface, mentionsEva: false, mentionedPeople: 1 }),
      ).toBe("quiet");
    }
  });

  test("a project chat is a group once a second person posts, counting the author", () => {
    const facts = {
      pinnedQuestion: undefined,
      evaFirstTurn: "done",
      posterIds: ["ana"],
    } as const;
    expect(projectChatStage({ ...facts, authorId: "ana" })).toBe("oneOnOne");
    expect(projectChatStage({ ...facts, authorId: "tom" })).toBe("group");
    expect(
      projectChatStage({ ...facts, posterIds: undefined, authorId: "ana" }),
    ).toBe("oneOnOne");
    expect(
      projectChatStage({ ...facts, evaFirstTurn: "pending", authorId: "tom" }),
    ).toBe("new");
    expect(
      projectChatStage({
        ...facts,
        pinnedQuestion: { askedAt: 1 },
        authorId: "tom",
      }),
    ).toBe("answering");
  });

  test("the client's guess counts only picker teammates other than the sender", () => {
    const tom = "tom_user_id_0000000000";
    const ana = "ana_user_id_0000000000";
    const doc = "doc_row_id_00000000000";
    const people = new Set([tom, ana]);
    expect(
      expectedChatMessageRoute(`@[Tom](${tom}) look`, SESSION, people, ana),
    ).toBe("quiet");
    expect(
      expectedChatMessageRoute(
        `@[Eva](${EVA_MENTION_ID}) @[Tom](${tom})`,
        SESSION,
        people,
        ana,
      ),
    ).toBe("wake");
    expect(
      expectedChatMessageRoute(`@[Ana](${ana}) me`, SESSION, people, ana),
    ).toBe("wake");
    expect(
      expectedChatMessageRoute(`@[Spec](${doc}) read`, SESSION, people, ana),
    ).toBe("wake");
    expect(
      expectedChatMessageRoute("plan the checkout", GROUP, people, ana),
    ).toBe("quiet");
  });
});

async function fixture(owner: "project" | "quickTask" = "project") {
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
    const projectId = await ctx.db.insert("projects", {
      repoId,
      userId: authorId,
      title: "Checkout",
      rawInput: "Checkout",
      numId: 1,
    });
    const quickTaskId = await insertStandaloneSession(ctx.db, {
      repoId,
      userId: authorId,
      createdBy: authorId,
      title: "Fix the promo box",
      status: "closed",
      numId: 2,
    });
    return { authorId, teammateId, repoId, projectId, quickTaskId };
  });
  const author = t.withIdentity({ subject: AUTHOR });
  const teammate = t.withIdentity({ subject: TEAMMATE });
  const { sessionId, chatId } = await author.mutation(api.sessions.ensureOwned, {
    owner:
      owner === "project"
        ? { kind: "project", projectId: ids.projectId }
        : { kind: "work", sessionId: ids.quickTaskId },
  });
  await t.run((ctx) =>
    ctx.db.patch(sessionId, { status: "active", sandboxId: "sbx-test" }),
  );
  return { t, author, teammate, chatId, ...ids };
}

type Fixture = Awaited<ReturnType<typeof fixture>>;

function post(f: Fixture, clerkUserId: string, message: string) {
  return f.t.withIdentity({ subject: clerkUserId }).mutation(api.chats.send, {
    timeZone: "UTC",
    target: f.chatId,
    message,
  });
}

function send(f: Fixture, clerkUserId: string, message: string) {
  return f.t.mutation(internal._sessions.execution.sendFromMcp, {
    clerkUserId,
    chatId: f.chatId,
    message,
    model: DEFAULT_AI_MODEL,
    sentViaOrchestrator: false,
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
      users: messages.filter((m) => m.role === "user").length,
      assistants: messages.filter((m) => m.role === "assistant").length,
      queued: queued.length,
      turns: turns.length,
    };
  });

const mentionToken = (name: string, id: Id<"users">) => `@[${name}](${id})`;

const EVA = `@[Eva](${EVA_MENTION_ID})`;

const addFinishedEvaTurn = (f: Fixture) =>
  f.t.run((ctx) =>
    ctx.db.insert("messages", {
      parentId: f.chatId,
      role: "assistant",
      content: "Planned the work.",
      timestamp: Date.now(),
    }),
  );

const quietRows = (f: Fixture) =>
  f.t.run(
    async (ctx) =>
      (
        await ctx.db
          .query("messages")
          .withIndex("by_parent", (q) => q.eq("parentId", f.chatId))
          .collect()
      ).filter((row) => row.quiet === true).length,
  );

describe("coordinator chat routing", () => {
  test(
    "a message for teammates only is posted quietly: no turn, nothing queued",
    async () => {
      const f = await fixture();
      await post(
        f,
        AUTHOR,
        `${mentionToken("Tom Mate", f.teammateId)} can you check the copy?`,
      );
      expect(await chatState(f)).toEqual({
        users: 1,
        assistants: 0,
        queued: 0,
        turns: 0,
      });

      await post(
        f,
        AUTHOR,
        `${mentionToken("Tom Mate", f.teammateId)} and the colours`,
      );
      expect(await chatState(f)).toEqual({
        users: 2,
        assistants: 0,
        queued: 0,
        turns: 0,
      });
    },
    TIMEOUT_MS,
  );

  test(
    "no mention, @Eva with a teammate, or an agent's send still starts Eva's turn",
    async () => {
      const f = await fixture();
      expect(await send(f, AUTHOR, "Plan the checkout work")).toBe("started");
      const h = await fixture();
      expect(
        await send(
          h,
          AUTHOR,
          `${mentionToken("Tom Mate", h.teammateId)} can you check the copy?`,
        ),
      ).toBe("started");
      const g = await fixture();
      expect(
        await send(
          g,
          AUTHOR,
          `@[Eva](${EVA_MENTION_ID}) split this up, ${mentionToken("Tom Mate", g.teammateId)} reviews`,
        ),
      ).toBe("started");
      expect((await chatState(g)).assistants).toBe(1);
    },
    TIMEOUT_MS,
  );
});

describe("quick task chat routing", () => {
  test(
    "a message for teammates only is quiet; @Eva with a teammate wakes Eva and she reads the quiet message",
    async () => {
      const f = await fixture("quickTask");
      await addFinishedEvaTurn(f);
      await post(
        f,
        AUTHOR,
        `${mentionToken("Tom Mate", f.teammateId)} can you check the copy?`,
      );
      expect(await chatState(f)).toMatchObject({ queued: 0, turns: 0 });
      expect(await quietRows(f)).toBe(1);
      await judgeAsAsk(f);
      const mentioned = await f.teammate.query(api.needsYou.list, {});
      expect(
        mentioned.some((row) => row.key.startsWith("notification:")),
      ).toBe(true);

      await post(
        f,
        AUTHOR,
        `${EVA} fix it, ${mentionToken("Tom Mate", f.teammateId)} reviews`,
      );
      expect(await chatState(f)).toMatchObject({ turns: 1 });
      expect(await quietRows(f)).toBe(1);
      const { prompt } = await f.author.mutation(api.sessionWorkflow.claimPendingTurn, {
        chatId: f.chatId,
        model: DEFAULT_AI_MODEL,
      });
      if (!prompt) throw new Error("Expected a daemon turn");
      expect(prompt).toContain(PEOPLE_SAID_HEADING);
      expect(prompt).toContain("Ana Author, ");
      expect(prompt).toContain("can you check the copy?");
      expect(prompt.indexOf("can you check the copy?")).toBeLessThan(
        prompt.indexOf("fix it,"),
      );
    },
    TIMEOUT_MS,
  );
});

async function judgeAsAsk(f: Fixture) {
  const mention = await f.t.run((ctx) =>
    ctx.db
      .query("notifications")
      .withIndex("by_user", (q) => q.eq("userId", f.teammateId))
      .order("desc")
      .first(),
  );
  if (!mention) throw new Error("The teammate was not mentioned");
  await f.t.mutation(internal.notifications.setUrgency, {
    notificationId: mention._id,
    urgency: "high",
  });
}

const posterIds = (f: Fixture) =>
  f.t.run(async (ctx) => (await ctx.db.get(f.chatId))?.posterIds);

const seedPosters = (f: Fixture, ids: Id<"users">[]) =>
  f.t.run((ctx) => ctx.db.patch(f.chatId, { posterIds: ids }));

describe("project chat: Eva answers only @Eva once more than one person posted", () => {
  test(
    "one person and Eva: every message wakes her, and the person is stored as a poster",
    async () => {
      const f = await fixture();
      await addFinishedEvaTurn(f);
      await post(f, AUTHOR, "I think checkout should ship first");
      expect(await chatState(f)).toMatchObject({ turns: 1 });
      expect(await quietRows(f)).toBe(0);
      expect(await posterIds(f)).toEqual([f.authorId]);
    },
    TIMEOUT_MS,
  );

  test(
    "two people: a message without @Eva is quiet; @Eva starts a main-chat turn that reads it",
    async () => {
      const f = await fixture();
      await addFinishedEvaTurn(f);
      await seedPosters(f, [f.authorId]);
      await post(f, TEAMMATE, "I think checkout should ship first");
      await post(f, AUTHOR, "Agreed, then the copy");
      expect(await chatState(f)).toMatchObject({
        assistants: 1,
        queued: 0,
        turns: 0,
      });
      expect(await quietRows(f)).toBe(2);
      expect(await posterIds(f)).toEqual([f.authorId, f.teammateId]);

      await post(f, AUTHOR, `${EVA} plan what we agreed`);
      expect(await chatState(f)).toMatchObject({ assistants: 2, turns: 1 });
      const eva = await f.t.run(async (ctx) =>
        (
          await ctx.db
            .query("messages")
            .withIndex("by_parent", (q) => q.eq("parentId", f.chatId))
            .collect()
        ).filter((row) => row.role === "assistant"),
      );
      expect(eva.every((row) => row.replyTo === undefined)).toBe(true);
      const { prompt } = await f.author.mutation(api.sessionWorkflow.claimPendingTurn, {
        chatId: f.chatId,
        model: DEFAULT_AI_MODEL,
      });
      if (!prompt) throw new Error("Expected a daemon turn");
      expect(prompt).toContain(PEOPLE_SAID_HEADING);
      expect(prompt).toContain("Ana Author, ");
      expect(prompt).toContain("Tom Mate, ");
      expect(prompt).toContain("> I think checkout should ship first");
      expect(prompt.indexOf("Agreed, then the copy")).toBeLessThan(
        prompt.indexOf("plan what we agreed"),
      );
    },
    TIMEOUT_MS,
  );

  test(
    "in a group, the chat's first message, an answer to a pinned question and an agent's send still wake Eva",
    async () => {
      const f = await fixture();
      await seedPosters(f, [f.teammateId]);
      await post(f, AUTHOR, "Plan the checkout work");
      expect((await chatState(f)).turns).toBe(1);

      const g = await fixture();
      await addFinishedEvaTurn(g);
      await seedPosters(g, [g.teammateId]);
      await g.t.run((ctx) =>
        ctx.db.patch(g.chatId, {
          pinnedQuestion: { payload: "[]", askedAt: Date.now() },
        }),
      );
      await post(g, AUTHOR, "Option A");
      expect(await chatState(g)).toMatchObject({ turns: 1 });
      expect(await quietRows(g)).toBe(0);

      const h = await fixture();
      await addFinishedEvaTurn(h);
      await seedPosters(h, [h.teammateId]);
      expect(await send(h, AUTHOR, "Plan the checkout work")).toBe("started");
    },
    TIMEOUT_MS,
  );
});

describe("mentions in Needs you", () => {
  test(
    "a teammate's mention waits as an ask until they answer its author",
    async () => {
      const f = await fixture();
      await post(
        f,
        AUTHOR,
        `${mentionToken("Tom Mate", f.teammateId)} can you check the copy?`,
      );
      expect(await f.teammate.query(api.needsYou.list, {})).toEqual([]);
      await judgeAsAsk(f);
      const before = await f.teammate.query(api.needsYou.list, {});
      const mention = before.find((row) => row.key.startsWith("notification:"));
      expect(mention?.group).toBe("ask");
      expect(mention?.source).toBe("project");
      expect(mention?.projectTitle).toBe("Checkout");
      expect(mention?.chatTarget).toBe(f.projectId);
      const authorRows = await f.author.query(api.needsYou.list, {});
      expect(authorRows.some((row) => row.key.startsWith("notification:"))).toBe(
        false,
      );

      await post(
        f,
        TEAMMATE,
        `${mentionToken("Ana Author", f.authorId)} looks good`,
      );
      const after = await f.teammate.query(api.needsYou.list, {});
      expect(after.some((row) => row.key.startsWith("notification:"))).toBe(false);
    },
    TIMEOUT_MS,
  );
});
