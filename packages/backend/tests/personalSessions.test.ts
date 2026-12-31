import { convexTest } from "convex-test";
import workflow from "@convex-dev/workflow/test";
import { afterEach, beforeEach, describe, expect, test, vi } from "bun:test";
import { api, internal } from "../convex/_generated/api";
import type { Id } from "../convex/_generated/dataModel";
import { createNotification } from "../convex/notifications";
import { recordPullRequest } from "../convex/_pullRequests/store";
import schema from "../convex/schema";
import { readBoard } from "./_helpers/board";
import { modules } from "./_helpers/convexModules";

const TIMEOUT_MS = 30_000;
const STARTER = "clerk|personal-starter";
const TEAMMATE = "clerk|personal-teammate";
const PROMPT = "Research competitor pricing";

async function fixture() {
  const t = convexTest(schema, modules);
  workflow.register(t);
  const ids = await t.run(async (ctx) => {
    const userId = await ctx.db.insert("users", { clerkId: STARTER });
    const teammateId = await ctx.db.insert("users", { clerkId: TEAMMATE });
    const teamId = await ctx.db.insert("teams", {
      name: "business",
      createdBy: userId,
      createdAt: 0,
    });
    for (const memberId of [userId, teammateId]) {
      await ctx.db.insert("teamMembers", {
        teamId,
        userId: memberId,
        role: "member",
        joinedAt: 0,
      });
    }
    const repoId = await ctx.db.insert("githubRepos", {
      owner: "vvedantb",
      name: "eva",
      installationId: 1,
      connectedBy: userId,
      teamId,
    });
    return { userId, teammateId, repoId };
  });
  const starter = t.withIdentity({ subject: STARTER });
  const teammate = t.withIdentity({ subject: TEAMMATE });
  const submit = async (kind: "run" | "save") =>
    (
      await starter.mutation(api.sessions.submitNewWork, {
        repoId: ids.repoId,
        prompt: PROMPT,
        submit: { kind },
      })
    ).sessionId;
  const boardIds = async () =>
    (await readBoard(teammate, ids.repoId)).map((row) => row._id);
  return { t, starter, teammate, submit, boardIds, ...ids };
}

type Fixture = Awaited<ReturnType<typeof fixture>>;

async function seenBy(user: Fixture["starter"], repoId: Id<"githubRepos">) {
  const [listed, picker, spotlight] = await Promise.all([
    user.query(api.sessions.list, { repoId }),
    user.query(api.mentions.listData, { repoId }),
    user.query(api.spotlight.search, { query: "research competitor" }),
  ]);
  return {
    listed: listed.length,
    picker: picker.filter((item) => item.kind === "session").length,
    spotlight: spotlight.filter((hit) => hit.type === "session").length,
  };
}

describe("personal sessions", () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  test(
    "a session that runs at once shows only to its starter, and opens by link for a teammate",
    async () => {
      const f = await fixture();
      const sessionId = await f.submit("run");
      await f.t.run((ctx) => ctx.db.patch(sessionId, { title: PROMPT }));

      expect(await f.boardIds()).toEqual([]);
      expect(await seenBy(f.starter, f.repoId)).toEqual({ listed: 1, picker: 1, spotlight: 1 });
      expect(await seenBy(f.teammate, f.repoId)).toEqual({ listed: 0, picker: 0, spotlight: 0 });
      const everyones = await f.teammate.query(api.sessions.listEveryone, { repoId: f.repoId });
      expect(everyones.map((row) => row._id)).toEqual([sessionId]);
      expect((await f.teammate.query(api.sessions.getWork, { id: sessionId }))?._id).toBe(sessionId);
    },
    TIMEOUT_MS,
  );

  test(
    "work saved for later, by a person or an agent, shows only in its starter's To Do until it is added",
    async () => {
      const f = await fixture();
      const savedId = await f.submit("save");
      const create = async (run: boolean) =>
        (
          await f.t.mutation(internal._agentTasks.mutations.createAgentTask, {
            userId: f.userId,
            run,
            repoId: f.repoId,
            description: PROMPT,
          })
        ).sessionId;
      const queuedId = await create(false);
      const startedId = await create(true);

      const todoIds = async (user: Fixture["starter"]) =>
        (await user.query(api.sessions.listTodo, { repoId: f.repoId })).map((row) => row._id);
      expect(await f.boardIds()).toEqual([]);
      expect(new Set(await todoIds(f.starter))).toEqual(new Set([savedId, queuedId, startedId]));
      expect(await todoIds(f.teammate)).toEqual([]);

      await f.starter.mutation(api.sessions.setOnBoard, { id: savedId, onBoard: true });
      expect(await f.boardIds()).toEqual([savedId]);
      expect(await todoIds(f.starter)).not.toContain(savedId);
      await f.starter.mutation(api.sessions.setOnBoard, { id: savedId, onBoard: false });
      expect(await f.boardIds()).toEqual([]);
      expect(await todoIds(f.starter)).toContain(savedId);
    },
    TIMEOUT_MS,
  );

  test(
    "a private To Do marked as Done goes on the Board and cannot leave it",
    async () => {
      const f = await fixture();
      const id = await f.submit("save");
      await f.starter.mutation(api.sessions.updateStatus, { id, status: "done" });
      expect(await f.boardIds()).toEqual([id]);
      await expect(
        f.starter.mutation(api.sessions.setOnBoard, { id, onBoard: false }),
      ).rejects.toThrow("Only the person who started");
    },
    TIMEOUT_MS,
  );

  test(
    "a PR does not put it on the Board",
    async () => {
      const f = await fixture();
      const sessionId = await f.submit("run");
      await f.t.run(async (ctx) => {
        await recordPullRequest(ctx, {
          owner: { kind: "session", sessionId },
          repoId: f.repoId,
          prUrl: "https://github.com/vvedantb/eva/pull/1",
          state: "open",
          primary: true,
          origin: "eva",
        });
      });
      expect(await f.boardIds()).toEqual([]);
    },
    TIMEOUT_MS,
  );

  test(
    "a mention shares it; other notifications do not",
    async () => {
      const f = await fixture();
      const sessionId = await f.submit("run");
      const notify = (type: "mention" | "system") =>
        f.t.run(async (ctx) => {
          await createNotification(ctx, {
            userId: f.teammateId,
            type,
            title: "Look at this",
            repoId: f.repoId,
            sessionId,
          });
        });
      await notify("system");
      expect(await f.boardIds()).toEqual([]);
      await notify("mention");
      expect(await f.boardIds()).toEqual([sessionId]);
    },
    TIMEOUT_MS,
  );

  test(
    "the starter adds and removes it, and a mention brings it back",
    async () => {
      const f = await fixture();
      const sessionId = await f.submit("run");
      const setOnBoard = (user: Fixture["starter"], onBoard: boolean) =>
        user.mutation(api.sessions.setOnBoard, { id: sessionId, onBoard });

      await setOnBoard(f.starter, true);
      expect(await f.boardIds()).toEqual([sessionId]);
      await expect(setOnBoard(f.teammate, false)).rejects.toThrow("Only the person who started");

      await setOnBoard(f.starter, false);
      expect(await f.boardIds()).toEqual([]);
      expect((await seenBy(f.teammate, f.repoId)).listed).toBe(0);

      await f.t.run(async (ctx) => {
        await createNotification(ctx, {
          userId: f.teammateId,
          type: "mention",
          title: "Look at this",
          repoId: f.repoId,
          sessionId,
        });
      });
      expect(await f.boardIds()).toEqual([sessionId]);
    },
    TIMEOUT_MS,
  );

  test(
    "a team owner and an Eva admin add and remove a teammate's work; a plain member cannot",
    async () => {
      const f = await fixture();
      const id = await f.submit("run");
      const projectId = await f.starter.mutation(api.projects.create, {
        repoId: f.repoId,
        rawInput: PROMPT,
      });
      const setBoth = async (onBoard: boolean) => {
        await f.teammate.mutation(api.sessions.setOnBoard, { id, onBoard });
        await f.teammate.mutation(api.projects.setOnBoard, { id: projectId, onBoard });
      };
      const managed = () => f.teammate.query(api.sessions.listManagedBoardRepoIds, {});
      const setRole = (role: "owner" | "member", isAdmin: boolean) =>
        f.t.run(async (ctx) => {
          const membership = await ctx.db
            .query("teamMembers")
            .withIndex("by_user", (q) => q.eq("userId", f.teammateId))
            .unique();
          if (!membership) throw new Error("Missing membership");
          await ctx.db.patch(membership._id, { role });
          await ctx.db.patch(f.teammateId, { isAdmin });
        });

      await expect(setBoth(true)).rejects.toThrow("Only the person who started");
      expect(await managed()).toEqual([]);

      await setRole("owner", false);
      expect(await managed()).toEqual([f.repoId]);
      await setBoth(true);
      expect(await f.boardIds()).toEqual([id]);

      await setRole("member", true);
      expect(await managed()).toEqual([f.repoId]);
      await setBoth(false);
      expect(await f.boardIds()).toEqual([]);
      expect((await f.starter.query(api.projects.get, { id: projectId }))?.personal).toBe(true);
    },
    TIMEOUT_MS,
  );

  test(
    "a session removed while a teammate owes a reply leaves In Review",
    async () => {
      const f = await fixture();
      const sessionId = await f.submit("run");
      await f.t.run((ctx) =>
        ctx.db.patch(sessionId, {
          personal: undefined,
          review: { askedAt: 1, waitingOn: [{ userId: f.teammateId, askedAt: 1 }] },
        }),
      );
      expect(await f.boardIds()).toContain(sessionId);
      await f.starter.mutation(api.sessions.setOnBoard, { id: sessionId, onBoard: false });
      expect(await f.boardIds()).toEqual([]);
    },
    TIMEOUT_MS,
  );

  test(
    "a new project starts off the Board, hidden from a teammate's search, until it is added or someone is mentioned",
    async () => {
      const f = await fixture();
      const id = await f.starter.mutation(api.projects.create, {
        repoId: f.repoId,
        rawInput: PROMPT,
      });
      await f.t.run((ctx) => ctx.db.patch(id, { title: PROMPT }));
      const personal = async () =>
        (await f.teammate.query(api.projects.get, { id }))?.personal;
      const finds = async (user: Fixture["starter"]) => {
        const [picker, spotlight] = await Promise.all([
          user.query(api.mentions.listData, { repoId: f.repoId }),
          user.query(api.spotlight.search, { query: "research competitor" }),
        ]);
        return [
          picker.filter((item) => item.kind === "project").length,
          spotlight.filter((hit) => hit.type === "project").length,
        ];
      };

      expect(await personal()).toBe(true);
      expect(await finds(f.starter)).toEqual([1, 1]);
      expect(await finds(f.teammate)).toEqual([0, 0]);

      await f.starter.mutation(api.projects.setOnBoard, { id, onBoard: true });
      expect(await finds(f.teammate)).toEqual([1, 1]);
      await expect(
        f.teammate.mutation(api.projects.setOnBoard, { id, onBoard: false }),
      ).rejects.toThrow("creator or lead");
      await f.starter.mutation(api.projects.setOnBoard, { id, onBoard: false });
      expect(await personal()).toBe(true);

      await f.t.run(async (ctx) => {
        await createNotification(ctx, {
          userId: f.teammateId,
          type: "mention",
          title: "Look at this",
          repoId: f.repoId,
          projectId: id,
        });
      });
      expect(await personal()).toBeUndefined();
    },
    TIMEOUT_MS,
  );

  test(
    "a project grouped from sessions is personal only when all of them are",
    async () => {
      const f = await fixture();
      const [first, second, shared] = [await f.submit("run"), await f.submit("run"), await f.submit("save")];
      await f.starter.mutation(api.sessions.setOnBoard, { id: shared, onBoard: true });
      const group = async (sessionIds: Id<"sessions">[]) => {
        const id = await f.starter.mutation(api.projects.createFromTasks, {
          repoId: f.repoId,
          title: PROMPT,
          sessionIds,
        });
        return (await f.starter.query(api.projects.get, { id }))?.personal;
      };
      expect(await group([first])).toBe(true);
      expect(await group([second, shared])).toBeUndefined();
    },
    TIMEOUT_MS,
  );
});

test("sessions list skips large backlog, drafts and archived work within a small read budget", async () => {
  const t = convexTest({ schema, modules, transactionLimits: { bytesRead: 4096 } });
  const repoId = await t.run(async ({ db }) => {
    const userId = await db.insert("users", { clerkId: STARTER, fullName: "x".repeat(5000) });
    await db.insert("inboxScopes", { clerkId: STARTER, userId, repoIds: [], emails: [] });
    const repoId = await db.insert("githubRepos", { owner: "test", name: "list", installationId: 1, connectedBy: userId });
    const base = { userId, repoId, title: "visible", status: "closed" as const };
    const large = { ...base, description: "x".repeat(20_000) };
    await db.insert("sessions", { ...large, workStatus: "todo" });
    await db.insert("sessions", { ...large, workStatus: "draft" });
    await db.insert("sessions", { ...large, workStatus: "done", archive: { archivedAt: 1 } });
    await db.insert("sessions", { ...large, workStatus: "in_progress", deletedAt: 1 });
    await db.insert("sessions", { ...base, workStatus: "done", updatedAt: 1 });
    await db.insert("sessions", { ...base, workStatus: "in_progress", updatedAt: 2 });
    return repoId;
  });
  const rows = await t.withIdentity({ subject: STARTER }).query(api.sessions.list, { repoId });
  expect(rows.map((row) => row.workStatus)).toEqual(["in_progress", "done"]);
});

test("my Work list reads only my shared, personal and legacy sessions", async () => {
  const t = convexTest({ schema, modules, transactionLimits: { bytesRead: 4096 } });
  const repoId = await t.run(async ({ db }) => {
    const userId = await db.insert("users", { clerkId: STARTER });
    const other = await db.insert("users", { clerkId: TEAMMATE });
    const repoId = await db.insert("githubRepos", { owner: "test", name: "mine", installationId: 1, connectedBy: userId });
    const base = { repoId, userId, status: "closed" as const, workStatus: "in_progress" as const };
    await db.insert("sessions", { ...base, createdBy: other, title: "Theirs", description: "x".repeat(20_000) });
    await db.insert("sessions", { ...base, userId: other, title: "Legacy teammate", description: "x".repeat(20_000) });
    await db.insert("sessions", { ...base, userId: other, createdBy: userId, title: "Shared", updatedAt: 3 });
    await db.insert("sessions", { ...base, personal: true, title: "Personal", updatedAt: 2 });
    await db.insert("sessions", { ...base, workStatus: "done", title: "Legacy", updatedAt: 1 });
    return repoId;
  });
  const rows = await t.withIdentity({ subject: STARTER }).query(api.sessions.listMine, { repoId });
  expect(rows.map(row => row.title)).toEqual(["Shared", "Personal", "Legacy"]);
});

test("a short first board page and a larger next page keep order and run timestamps", async () => {
  const { t, starter, repoId, userId } = await fixture();
  await t.run(async ({ db }) => {
    for (let i = 1; i <= 35; i++) {
      const sessionId = await db.insert("sessions", {
        repoId, userId, title: String(i), updatedAt: i, status: "closed", workStatus: "done",
      });
      if (i === 24) await db.insert("agentTaskRunSummaries", { repoId, sessionId });
      if (i === 23) await db.insert("agentTaskRunSummaries", { repoId, sessionId, lastRunStartedAt: 123 });
    }
  });
  const read = (numItems: number, cursor: string | null) =>
    starter.query(api.sessions.listBoardPage, {
      repoIds: [repoId], column: "done", q: "", user: "all", tags: [], timeRange: "all",
      sortField: "updated", sortDir: "desc", now: 1000, paginationOpts: { numItems, cursor },
    });
  const first = await read(12, null);
  expect(first.page).toHaveLength(12);
  expect(first.isDone).toBe(false);
  const rest = await read(30, first.continueCursor);
  expect(rest.isDone).toBe(true);
  const rows = [...first.page, ...rest.page];
  expect(rows.map(row => row.title)).toEqual(Array.from({ length: 35 }, (_, i) => String(35 - i)));
  expect(rows.flatMap(row => row.lastRunStartedAt === undefined ? [] : [row.title, row.lastRunStartedAt])).toEqual(["23", 123]);
});
