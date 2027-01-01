import { convexTest } from "convex-test";
import { describe, expect, test } from "bun:test";
import { api, internal } from "../convex/_generated/api";
import schema from "../convex/schema";
import { needsYouGroupForProjectTask } from "@eva/shared/needsYou";
import { modules } from "./_helpers/convexModules";

const CLERK_ID = "clerk|needs-you";
const OTHER_CLERK_ID = "clerk|needs-you-other";

describe("Needs you rules", () => {
  test("a project task lands in its group; the rest stay on the project", () => {
    expect(needsYouGroupForProjectTask("question")).toBe("question");
    expect(needsYouGroupForProjectTask("review")).toBeUndefined();
    expect(needsYouGroupForProjectTask("failed")).toBe("failed");
    expect(needsYouGroupForProjectTask("stopped")).toBeUndefined();
    expect(needsYouGroupForProjectTask(undefined)).toBeUndefined();
  });
});

describe("needsYou.list", () => {
  test("lists what waits for the caller, by group", async () => {
    const t = convexTest(schema, modules);
    const { repoId } = await t.run(async (ctx) => {
      const userId = await ctx.db.insert("users", { clerkId: CLERK_ID });
      const otherUserId = await ctx.db.insert("users", { clerkId: OTHER_CLERK_ID });
      const repoId = await ctx.db.insert("githubRepos", {
        owner: "vvedantb",
        name: "eva",
        installationId: 1,
        connectedBy: userId,
      });
      const projectId = await ctx.db.insert("projects", {
        repoId,
        userId,
        title: "Checkout",
        rawInput: "Checkout",
        numId: 1,
      });
      const work = {
        repoId,
        status: "closed" as const,
        createdAt: 0,
        updatedAt: 0,
      };
      await ctx.db.insert("sessions", {
        ...work,
        projectId,
        title: "Promo code box",
        workStatus: "todo",
        numId: 1,
        userId: otherUserId,
        createdBy: otherUserId,
      });
      await ctx.db.insert("sessions", {
        ...work,
        title: "Fix login test",
        workStatus: "in_progress",
        prState: "open",
        prUrl: "https://github.com/vvedantb/eva/pull/1466",
        numId: 2,
        userId,
        createdBy: userId,
      });
      const failedSessionId = await ctx.db.insert("sessions", {
        ...work,
        title: "Seed script",
        workStatus: "todo",
        numId: 3,
        userId,
        createdBy: userId,
      });
      await ctx.db.insert("turns", {
        entityId: failedSessionId,
        sessionId: failedSessionId,
        streamingEntityId: String(failedSessionId),
        state: "error",
        open: false,
        turnStartedAt: 1,
        finishedAt: 2,
        leaseExpiresAt: 2,
        leaseGeneration: 1,
        model: "claude:opus",
        repoId,
        taskRun: { mode: "implementation" },
      });
      await ctx.db.insert("sessions", {
        ...work,
        title: "Someone else's PR",
        workStatus: "in_progress",
        prState: "open",
        prUrl: "https://github.com/vvedantb/eva/pull/1467",
        numId: 4,
        userId: otherUserId,
        createdBy: otherUserId,
      });
      return { repoId };
    });

    const rows = await t
      .withIdentity({ subject: CLERK_ID })
      .query(api.needsYou.list, {});
    const byTitle = new Map(rows.map((row) => [row.title, row]));
    expect(byTitle.has("Promo code box")).toBe(false);
    expect(byTitle.has("Fix login test")).toBe(false);
    expect(byTitle.get("Seed script")?.group).toBe("failed");
    expect(byTitle.has("Someone else's PR")).toBe(false);

    const scoped = await t
      .withIdentity({ subject: CLERK_ID })
      .query(api.needsYou.list, { repoId });
    expect(scoped).toHaveLength(rows.length);
  });
});

test("large projects list a teammate's escalated asks and retry failures, without open PRs, private drafts or archived rows", async () => {
  const t = convexTest(schema, modules);
  await t.run(async ({ db }) => {
    const userId = await db.insert("users", { clerkId: CLERK_ID });
    const other = await db.insert("users", { clerkId: OTHER_CLERK_ID });
    const repoId = await db.insert("githubRepos", { owner: "sample", name: "test", installationId: 1, connectedBy: userId });
    const projectId = await db.insert("projects", { repoId, userId, title: "Project", rawInput: "Test" });
    const base = { projectId, repoId, userId: other, createdBy: other, status: "closed" as const, updatedAt: 3, createdAt: 1 };
    for (let i = 0; i < 500; i++) {
      await db.insert("sessions", { ...base, title: "History", workStatus: "done" });
    }
    await db.insert("sessions", {
      coordinatorOf: projectId, repoId, userId, title: "Coordinator",
      status: "closed", lastTurnFinishedAt: 10,
    });
    for (const [title, workStatus, prState] of [
      ["Asks", "in_progress", undefined],
      ["Draft", "draft", undefined],
      ["Finished", "done", undefined],
      ["Asks with a PR", "in_progress", "open"],
    ] as const) {
      const sessionId = await db.insert("sessions", { ...base, title, workStatus, prState });
      await db.insert("projectTaskReports", { projectId, sessionId, kind: "ask", state: "open", text: "Waiting", createdAt: 2 });
    }
    await db.insert("sessions", { ...base, title: "Review", workStatus: "in_progress", prState: "open" });
    await db.insert("sessions", { ...base, title: "Archived", workStatus: "in_progress", prState: "open", deletedAt: 4 });
    const sessionId = await db.insert("sessions", { ...base, title: "Failed", workStatus: "todo", coordinatorRetries: 1 });
    await db.insert("turns", {
      repoId, sessionId, entityId: sessionId, streamingEntityId: String(sessionId),
      state: "error", open: false, turnStartedAt: 2, finishedAt: 3, leaseExpiresAt: 3,
      leaseGeneration: 1, model: "claude:opus", taskRun: { mode: "implementation" },
    });
  });
  const user = t.withIdentity({ subject: CLERK_ID });
  const rows = await user.query(api.needsYou.list, {});
  await t.mutation(internal.migrations.backfillInboxProjects, {});
  expect(await user.query(api.needsYou.list, {})).toEqual(rows);
  expect(rows.map(row => [row.title, row.group])).toEqual([
    ["Asks", "question"], ["Asks with a PR", "question"], ["Failed", "failed"],
  ]);
});

test("the five-repo inbox with two drafts reads under 1 KB", async () => {
  const t = convexTest({ schema, modules, transactionLimits: { bytesRead: 999 } });
  await t.run(async ({ db }) => {
    const userId = await db.insert("users", { clerkId: CLERK_ID });
    const repoIds = await Promise.all([1, 2, 3, 4, 5].map(installationId =>
      db.insert("githubRepos", { owner: "test", name: "repo", installationId, connectedBy: userId })));
    const emails = await Promise.all([1, 2].map(async numId => {
      const repoId = repoIds[0];
      const title = "Weekly activity report";
      const id = await db.insert("automations", {
        repoId, title, createdBy: userId, numId, createdAt: 1, updatedAt: 1, cronSchedule: "",
        enabled: true, description: "x".repeat(5000), sendEmail: true, inboxEmail: { status: "draft", at: 1 },
      });
      return { id, repoId, title, href: "/test/repo/automations/" + numId + "/latest", at: 1 };
    }));
    await db.insert("inboxScopes", { clerkId: CLERK_ID, userId, repoIds, emails });
  });
  const rows = await t.withIdentity({ subject: CLERK_ID }).query(api.needsYou.list, {});
  expect(rows.map(row => row.group)).toEqual(["email", "email"]);
});

test("a cached inbox follows team membership, hidden repositories and Clerk rebinding", async () => {
  const t = convexTest(schema, modules);
  const email = "test@example.org";
  const { userId, teamId, repoId } = await t.run(async ({ db }) => {
    const owner = await db.insert("users", { clerkId: OTHER_CLERK_ID });
    const userId = await db.insert("users", { clerkId: CLERK_ID, email });
    const teamId = await db.insert("teams", { name: "team", createdBy: owner, createdAt: 1 });
    await db.insert("teamMembers", { teamId, userId: owner, role: "owner", joinedAt: 1 });
    await db.insert("teamMembers", { teamId, userId, role: "member", joinedAt: 1 });
    const repoId = await db.insert("githubRepos", { teamId, owner: "team", name: "repo", installationId: 1 });
    await db.insert("automations", {
      repoId, title: "Report", systemKey: "find-critical-bugs", createdBy: userId, createdAt: 1, updatedAt: 1, cronSchedule: "",
      enabled: true, description: "", sendEmail: true, inboxEmail: { status: "draft", at: 1 },
    });
    return { userId, teamId, repoId };
  });
  const user = t.withIdentity({ subject: CLERK_ID });
  const owner = t.withIdentity({ subject: OTHER_CLERK_ID });
  const refresh = () => t.mutation(internal.migrations.refreshInboxScope, { userId });
  const rows = () => user.query(api.needsYou.list, {});
  const visible = async () => (await user.query(api.githubRepos.list, {})).map(repo => repo._id);
  const expected = await rows();
  expect(expected).toHaveLength(1);
  expect(expected[0].title).toBe("Find critical bugs");
  await refresh();
  expect((await t.run(ctx => ctx.db.query("inboxScopes").unique()))?.emails[0]?.title).toBeUndefined();
  expect(await rows()).toEqual(expected);
  expect(await visible()).toEqual([repoId]);
  await owner.mutation(api.githubRepos.toggleHidden, { repoId, hidden: true });
  expect(await rows()).toEqual([]);
  await refresh();
  expect(await visible()).toEqual([]);
  expect((await user.query(api.githubRepos.list, { includeHidden: true })).map(repo => repo._id)).toEqual([repoId]);
  await owner.mutation(api.githubRepos.toggleHidden, { repoId, hidden: false });
  expect(await rows()).toEqual(expected);
  await refresh();
  await owner.mutation(api.teamMembers.remove, { teamId, userId });
  expect(await rows()).toEqual([]);
  expect(await visible()).toEqual([]);
  await refresh();
  await owner.mutation(api.teamMembers.add, { teamId, userEmail: email });
  await refresh();
  expect(await rows()).toEqual(expected);
  const rebound = t.withIdentity({ subject: "new-clerk", email, emailVerified: true });
  await rebound.mutation(api.auth.ensureUserExists, {});
  await expect(rows()).rejects.toThrow();
  expect(await rebound.query(api.needsYou.list, {})).toEqual(expected);
});
