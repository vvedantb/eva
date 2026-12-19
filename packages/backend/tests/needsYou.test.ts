import { convexTest } from "convex-test";
import { describe, expect, test } from "bun:test";
import { api } from "../convex/_generated/api";
import schema from "../convex/schema";
import {
  groupNeedsYou,
  needsYouGroupForProjectTask,
  needsYouGroupForQuickTask,
  needsYouGroupForSession,
  needsYouSourceLabel,
} from "@eva/shared/needsYou";
import { modules } from "./_helpers/convexModules";

const CLERK_ID = "clerk|needs-you";
const OTHER_CLERK_ID = "clerk|needs-you-other";

describe("Needs you rules", () => {
  test("a project task lands in its group; the rest stay on the project", () => {
    expect(needsYouGroupForProjectTask("question")).toBe("question");
    expect(needsYouGroupForProjectTask("review")).toBe("review");
    expect(needsYouGroupForProjectTask("failed")).toBe("failed");
    expect(needsYouGroupForProjectTask("stopped")).toBeUndefined();
    expect(needsYouGroupForProjectTask(undefined)).toBeUndefined();
  });

  test("a quick task waits on its open PR or its failed run", () => {
    const base = { lastRunFailed: false };
    expect(
      needsYouGroupForQuickTask({ ...base, status: "code_review", prState: "open" }),
    ).toBe("review");
    expect(
      needsYouGroupForQuickTask({ ...base, status: "code_review", prState: "draft" }),
    ).toBeUndefined();
    expect(
      needsYouGroupForQuickTask({ status: "todo", lastRunFailed: true }),
    ).toBe("failed");
    expect(needsYouGroupForQuickTask({ ...base, status: "todo" })).toBeUndefined();
    expect(needsYouGroupForSession({ prState: "open" })).toBe("review");
    expect(needsYouGroupForSession({ prState: "merged" })).toBeUndefined();
  });

  test("groups keep their order, newest first, and drop empty groups", () => {
    const groups = groupNeedsYou([
      { group: "failed" as const, at: 1 },
      { group: "question" as const, at: 1 },
      { group: "question" as const, at: 5 },
    ]);
    expect(groups.map((group) => group.label)).toEqual(["Questions", "Failed"]);
    expect(groups[0]?.rows.map((row) => row.at)).toEqual([5, 1]);
    expect(needsYouSourceLabel({ source: "project", projectTitle: "Checkout" })).toBe(
      "Project · Checkout",
    );
    expect(needsYouSourceLabel({ source: "quick_task" })).toBe("Quick task");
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
        workStatus: "code_review",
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
        workStatus: "code_review",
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
    expect(byTitle.get("Fix login test")?.group).toBe("review");
    expect(byTitle.get("Fix login test")?.detail).toBe("PR #1466");
    expect(byTitle.get("Seed script")?.group).toBe("failed");
    expect(byTitle.has("Someone else's PR")).toBe(false);

    const scoped = await t
      .withIdentity({ subject: CLERK_ID })
      .query(api.needsYou.list, { repoId });
    expect(scoped).toHaveLength(rows.length);
  });
});

test("large projects keep open reviews, escalated asks and retry failures without private drafts or archived rows", async () => {
  const t = convexTest(schema, modules);
  await t.run(async ({ db }) => {
    const userId = await db.insert("users", { clerkId: CLERK_ID });
    const other = await db.insert("users", { clerkId: OTHER_CLERK_ID });
    const repoId = await db.insert("githubRepos", { owner: "sample", name: "test", installationId: 1, connectedBy: userId });
    const projectId = await db.insert("projects", { repoId, userId, title: "Project", rawInput: "Test" });
    const base = { projectId, repoId, userId: other, createdBy: other, status: "closed" as const, updatedAt: 3, createdAt: 1 };
    for (let i = 0; i < 500; i++) {
      await db.insert("sessions", { ...base, title: "History", workStatus: i % 2 ? "done" : "cancelled" });
    }
    await db.insert("sessions", {
      coordinatorOf: projectId, repoId, userId, title: "Coordinator",
      status: "closed", lastTurnFinishedAt: 10,
    });
    for (const workStatus of ["in_progress", "draft", "cancelled", "business_review"] as const) {
      const sessionId = await db.insert("sessions", {
        ...base, title: workStatus, workStatus, prState: workStatus === "business_review" ? "open" : undefined,
      });
      await db.insert("projectTaskReports", { projectId, sessionId, kind: "ask", state: "open", text: "Waiting", createdAt: 2 });
    }
    await db.insert("sessions", { ...base, title: "Review", workStatus: "done", prState: "open" });
    await db.insert("sessions", { ...base, title: "Archived", workStatus: "code_review", prState: "open", deletedAt: 4 });
    const sessionId = await db.insert("sessions", { ...base, title: "Failed", workStatus: "todo", coordinatorRetries: 1 });
    await db.insert("turns", {
      repoId, sessionId, entityId: sessionId, streamingEntityId: String(sessionId),
      state: "error", open: false, turnStartedAt: 2, finishedAt: 3, leaseExpiresAt: 3,
      leaseGeneration: 1, model: "claude:opus", taskRun: { mode: "implementation" },
    });
  });
  const user = t.withIdentity({ subject: CLERK_ID });
  const rows = await user.query(api.needsYou.list, {});
  expect(rows.map(row => [row.title, row.group])).toEqual([
    ["in_progress", "question"], ["business_review", "question"], ["Review", "review"], ["Failed", "failed"],
  ]);
});
