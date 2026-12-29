import { convexTest } from "convex-test";
import workflow from "@convex-dev/workflow/test";
import { afterEach, beforeEach, describe, expect, mock, test, vi } from "bun:test";
import type { BoardColumn } from "@eva/shared";
import { askReply } from "@eva/shared/asks";
import { appendCitationsToPrompt } from "@eva/shared/assistantCitation";
import { inboxRows } from "@eva/shared/inbox";
import { api, internal } from "../convex/_generated/api";
import type { Id } from "../convex/_generated/dataModel";
import schema from "../convex/schema";
import { readBoard } from "./_helpers/board";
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
type Name = "Ana" | "Ben" | "Cat";
const NAMES: readonly Name[] = ["Ana", "Ben", "Cat"];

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
    const user = (name: Name) =>
      ctx.db.insert("users", { clerkId: `clerk|${name}`, fullName: name });
    const users: Record<Name, Id<"users">> = {
      Ana: await user("Ana"),
      Ben: await user("Ben"),
      Cat: await user("Cat"),
    };
    const teamId = await ctx.db.insert("teams", { name: "Eva", createdBy: users.Ana, createdAt: now });
    for (const name of NAMES) {
      await ctx.db.insert("teamMembers", { teamId, userId: users[name], role: "member", joinedAt: now });
    }
    const repoId = await ctx.db.insert("githubRepos", {
      owner: "vvedantb",
      name: "eva",
      installationId: 1,
      connectedBy: users.Ana,
      teamId,
    });
    const sessionId = await ctx.db.insert("sessions", {
      workStatus: "in_progress",
      repoId,
      userId: users.Ana,
      createdBy: users.Ana,
      title: "Login fix",
      status: "active",
      createdAt: now,
      updatedAt: now,
    });
    const chatId = await ctx.db.insert("sessionChats", { sessionId, repoId, userId: users.Ana });
    return { users, repoId, sessionId, chatId };
  });
  const as = (name: Name) => t.withIdentity({ subject: `clerk|${name}` });
  return { t, as, ...ids };
}

type Fixture = Awaited<ReturnType<typeof fixture>>;

const at = (f: Fixture, name: Name) => `@[${name}](${f.users[name]})`;

async function actAsJev(f: Fixture, name: Name, choice: "reply" | "fyi" | "withdraw") {
  const newest = await f.t.run(async (ctx) =>
    (
      await ctx.db
        .query("notifications")
        .withIndex("by_user", (q) => q.eq("userId", f.users[name]))
        .order("desc")
        .collect()
    ).find((row) => row.type === "mention"),
  );
  if (!newest) throw new Error(`${name} was not mentioned`);
  if (choice === "withdraw") {
    await f.t.mutation(internal.notifications.withdrawMention, { notificationId: newest._id });
  } else {
    await f.t.mutation(internal.notifications.setUrgency, {
      notificationId: newest._id,
      urgency: choice === "reply" ? "high" : "normal",
    });
  }
  return newest._id;
}

const say = (f: Fixture, name: Name, message: string, target: Id<"sessionChats"> = f.chatId) =>
  f.as(name).mutation(api.chats.send, { timeZone: "UTC", target, message });

async function ask(f: Fixture, from: Name, to: Name, choice: "reply" | "fyi" | "withdraw" = "reply") {
  await say(f, from, `${at(f, to)} can you check this?`);
  return await actAsJev(f, to, choice);
}

const session = (f: Fixture) => f.t.run((ctx) => ctx.db.get(f.sessionId));

const waitingOn = async (f: Fixture) =>
  (await session(f))?.review?.waitingOn.map((row) => NAMES.find((name) => f.users[name] === row.userId));

const boardCount = async (f: Fixture, column: BoardColumn) =>
  (
    await f.as("Ana").query(api.sessions.countBoard, {
      repoIds: [f.repoId],
      column,
      q: "",
      user: "all",
      tags: [],
      timeRange: "all",
      sortField: "created",
      sortDir: "asc",
      now: Date.now(),
    })
  ).count;

describe("In Review follows who was asked", () => {
  test(
    "an ask puts the session In Review on the Board; the person's reply takes it back",
    async () => {
      const f = await fixture();
      await f.t.mutation(internal.migrations.backfillRepoTaskTags, {});
      await ask(f, "Ana", "Ben", "fyi");
      expect(await waitingOn(f)).toBeUndefined();
      expect(await boardCount(f, "in_progress")).toBe(1);

      await ask(f, "Ana", "Ben");
      expect((await session(f))?.review?.waitingOn).toMatchObject([
        { userId: f.users.Ben, askedBy: f.users.Ana },
      ]);
      expect(await boardCount(f, "in_review")).toBe(1);
      expect(await boardCount(f, "in_progress")).toBe(0);
      expect((await readBoard(f.as("Ana"), f.repoId)).map((row) => row.title)).toEqual(["Login fix"]);

      await say(f, "Cat", `${at(f, "Ana")} looks good to me`);
      expect(await waitingOn(f)).toEqual(["Ben"]);
      await say(f, "Ben", `${at(f, "Ana")} yes, ship it`);
      expect(await waitingOn(f)).toBeUndefined();
      expect(await boardCount(f, "in_progress")).toBe(1);
      expect((await session(f))?.workStatus).toBe("in_progress");
    },
    TIMEOUT_MS,
  );

  test(
    "an ask in a thread ends with a reply in that thread, or a mention of its asker",
    async () => {
      const f = await fixture();
      const rootId = await f.t.run((ctx) =>
        ctx.db.insert("messages", {
          parentId: f.chatId,
          role: "user",
          content: "The copy",
          timestamp: Date.now(),
          userId: f.users.Ana,
        }),
      );
      await f.as("Ana").mutation(api.threads.reply, { rootId, content: `${at(f, "Ben")} is this right?` });
      await actAsJev(f, "Ben", "reply");
      expect(await waitingOn(f)).toEqual(["Ben"]);
      await say(f, "Ben", `${at(f, "Cat")} something else`);
      expect(await waitingOn(f)).toEqual(["Ben"]);
      await f.as("Ben").mutation(api.threads.reply, { rootId, content: "Yes" });
      expect(await waitingOn(f)).toBeUndefined();

      await f.as("Ana").mutation(api.threads.reply, { rootId, content: `${at(f, "Ben")} and this?` });
      await actAsJev(f, "Ben", "reply");
      expect(await waitingOn(f)).toEqual(["Ben"]);
      await say(f, "Ben", `${at(f, "Ana")} also yes`);
      expect(await waitingOn(f)).toBeUndefined();
    },
    TIMEOUT_MS,
  );

  test(
    "an ask stays on its person's card until they answer the asker",
    async () => {
      const f = await fixture();
      await ask(f, "Ana", "Ben");
      await ask(f, "Cat", "Ben");
      await ask(f, "Cat", "Ben", "fyi");
      const cards = () => f.as("Ben").query(api.asks.listForChat, { chatId: f.chatId });
      const open = await cards();
      expect(open.map((card) => [card.name, card.message?.text])).toEqual([
        ["Cat", "@Ben can you check this?"],
        ["Ana", "@Ben can you check this?"],
      ]);
      const listed = await f.as("Ben").query(api.needsYou.list, {});
      expect(inboxRows(listed).map((row) => [row.title, row.action]).sort()).toEqual([
        ["Ana asked you", "reply"],
        ["Cat asked you", "reply"],
      ]);

      await say(f, "Ben", `${at(f, "Ana")} yes`);
      expect((await cards()).map((card) => card.name)).toEqual(["Cat"]);

      const quote = open[0] ? askReply(open[0]).quote : null;
      if (!quote) throw new Error("Cat's message was not found");
      await say(f, "Ben", appendCitationsToPrompt("on it", [quote]));
      expect(await cards()).toEqual([]);
    },
    TIMEOUT_MS,
  );

  test(
    "a post that answers someone else closes no ask",
    async () => {
      const f = await fixture();
      await ask(f, "Ana", "Ben");
      await say(f, "Ben", `${at(f, "Cat")} the button should be blue`);
      expect(await waitingOn(f)).toEqual(["Ben"]);
    },
    TIMEOUT_MS,
  );

  test(
    "Dismiss closes one ask, and Undo opens it again",
    async () => {
      const f = await fixture();
      const askId = await ask(f, "Ana", "Ben");
      await f.as("Ben").mutation(api.notifications.archiveMany, { ids: [askId] });
      expect(await waitingOn(f)).toBeUndefined();
      await f.as("Ben").mutation(api.notifications.unarchiveMany, { ids: [askId] });
      expect(await waitingOn(f)).toEqual(["Ben"]);
    },
    TIMEOUT_MS,
  );

  test(
    "a decision an agent needs closes when its person posts in the chat, not when a teammate does",
    async () => {
      const f = await fixture();
      await f.t.mutation(internal.mcp.agentInteractionQueries.notifyUserFromAgent, {
        userId: f.users.Ben,
        title: "Which rollout date?",
        urgency: "normal",
        needsDecision: true,
        chat: { kind: "session", id: f.sessionId },
      });
      const waiting = async () =>
        (await f.as("Ben").query(api.needsYou.list, {})).map((row) => row.group);
      await say(f, "Ana", `${at(f, "Cat")} let us wait for Ben`);
      expect(await waiting()).toEqual(["decision"]);
      await say(f, "Ben", `${at(f, "Ana")} 12 January`);
      expect(await waiting()).toEqual([]);
    },
    TIMEOUT_MS,
  );

  test(
    "a withdrawal closes only its author's asks of that person",
    async () => {
      const f = await fixture();
      await ask(f, "Ana", "Ben");
      await ask(f, "Ana", "Cat");
      await ask(f, "Ana", "Ben", "withdraw");
      expect(await waitingOn(f)).toEqual(["Cat"]);
      await ask(f, "Ben", "Cat", "withdraw");
      expect(await waitingOn(f)).toEqual(["Cat"]);
    },
    TIMEOUT_MS,
  );

  test(
    "Done beats an open ask and closes it, so a reopened session is not In Review",
    async () => {
      const f = await fixture();
      const askId = await ask(f, "Ana", "Ben");
      await f.as("Ana").mutation(api.sessions.updateStatus, { id: f.sessionId, status: "done" });
      expect(await boardCount(f, "done")).toBe(1);
      expect(await boardCount(f, "in_review")).toBe(0);
      expect((await f.t.run((ctx) => ctx.db.get(askId)))?.read).toBe(true);
      await f.as("Ana").mutation(api.sessions.updateStatus, { id: f.sessionId, status: "in_progress" });
      expect(await waitingOn(f)).toBeUndefined();
    },
    TIMEOUT_MS,
  );
});

async function projectFixture() {
  const f = await fixture();
  const { projectId, projectChatId } = await f.t.run(async (ctx) => {
    const { repoId, users } = f;
    const projectId = await ctx.db.insert("projects", {
      userId: users.Ana,
      repoId,
      title: "Sign-in",
      rawInput: "Sign-in",
    });
    const coordinatorId = await ctx.db.insert("sessions", {
      coordinatorOf: projectId,
      userId: users.Ana,
      repoId,
      title: "Sign-in",
      status: "active",
    });
    const projectChatId = await ctx.db.insert("sessionChats", {
      sessionId: coordinatorId,
      repoId,
      userId: users.Ana,
    });
    await ctx.db.patch(f.sessionId, { projectId });
    return { projectId, projectChatId };
  });
  const row = async (name: Name) => {
    const [status] = await f.as(name).query(api.projects.listStatusesForRepo, { repoId: f.repoId });
    return {
      stage: status?.stage,
      asksYou: status?.asksYou,
      waitingOn: status?.review?.waitingOn.map((ask) => NAMES.find((n) => f.users[n] === ask.userId)),
    };
  };
  return { ...f, projectId, projectChatId, row };
}

describe("a project is In Review like a session", () => {
  test(
    "an ask in its chat or in one of its sessions puts it In Review; the last reply takes it back",
    async () => {
      const f = await projectFixture();
      expect(await f.row("Ben")).toEqual({ stage: "in_progress", asksYou: false, waitingOn: undefined });

      await say(f, "Ana", `${at(f, "Ben")} is the plan right?`, f.projectChatId);
      await actAsJev(f, "Ben", "reply");
      expect(await f.row("Ben")).toEqual({ stage: "in_review", asksYou: true, waitingOn: ["Ben"] });
      expect(await f.as("Ana").query(api.projects.waitsOnPerson, { id: f.projectId })).toBe(true);

      await ask(f, "Ana", "Cat");
      expect(await f.row("Ana")).toEqual({ stage: "in_review", asksYou: false, waitingOn: ["Ben", "Cat"] });

      await say(f, "Ben", `${at(f, "Ana")} yes`, f.projectChatId);
      expect(await f.row("Ben")).toEqual({ stage: "in_review", asksYou: false, waitingOn: ["Cat"] });
      await say(f, "Cat", `${at(f, "Ana")} yes`);
      expect((await f.row("Cat")).stage).toBe("in_progress");
    },
    TIMEOUT_MS,
  );

  test(
    "Done closes the asks in its chat, so a reopened project is not In Review",
    async () => {
      const f = await projectFixture();
      await say(f, "Ana", `${at(f, "Ben")} is the plan right?`, f.projectChatId);
      const askId = await actAsJev(f, "Ben", "reply");
      await f.as("Ana").mutation(api.projects.setCompleted, { id: f.projectId, completed: true });
      expect((await f.row("Ana")).stage).toBe("done");
      expect((await f.t.run((ctx) => ctx.db.get(askId)))?.read).toBe(true);
      await f.as("Ana").mutation(api.projects.setCompleted, { id: f.projectId, completed: false });
      expect((await f.row("Ana")).stage).toBe("in_progress");
    },
    TIMEOUT_MS,
  );
});
