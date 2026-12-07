import { convexTest } from "convex-test";
import { describe, expect, test } from "bun:test";
import { internal } from "../convex/_generated/api";
import schema from "../convex/schema";
import { modules } from "./_helpers/convexModules";

const DAY = 24 * 60 * 60 * 1000;

describe("3-day reminders", () => {
  test("raise unanswered mentions and untouched reviews once per 3 days, within 4 weeks", async () => {
    const t = convexTest(schema, modules);
    const now = Date.now();
    const ids = await t.run(async (ctx) => {
      const author = await ctx.db.insert("users", { clerkId: "clerk|ana", fullName: "Ana" });
      const reader = await ctx.db.insert("users", { clerkId: "clerk|ben", fullName: "Ben" });
      const repoId = await ctx.db.insert("githubRepos", {
        owner: "vvedantb",
        name: "eva",
        installationId: 1,
        connectedBy: author,
      });
      const mention = (createdAt: number, extra: { read?: boolean; archivedAt?: number } = {}) =>
        ctx.db.insert("notifications", {
          userId: reader,
          type: "mention",
          title: "Ana mentioned you",
          read: extra.read ?? false,
          archivedAt: extra.archivedAt,
          repoId,
          chatTarget: "chat",
          createdAt,
        });
      const waiting = await mention(now - 4 * DAY);
      const fresh = await mention(now - 1 * DAY);
      const answered = await mention(now - 4 * DAY, { read: true });
      const done = await mention(now - 4 * DAY, { archivedAt: now - DAY });
      const ancient = await mention(now - 40 * DAY);
      const review = await ctx.db.insert("agentTasks", {
        repoId,
        title: "Fix flaky login test",
        status: "code_review",
        numId: 77,
        createdAt: now - 5 * DAY,
        updatedAt: now - 4 * DAY,
        createdBy: author,
        assignedTo: reader,
      });
      return { reader, waiting, fresh, answered, done, ancient, review };
    });

    expect(await t.mutation(internal._notifications.reminders.remindWaiting, {})).toEqual({
      mentions: 1,
      reviews: 1,
    });
    const rows = await t.run(async (ctx) => ({
      waiting: await ctx.db.get(ids.waiting),
      fresh: await ctx.db.get(ids.fresh),
      answered: await ctx.db.get(ids.answered),
      done: await ctx.db.get(ids.done),
      ancient: await ctx.db.get(ids.ancient),
      reviewNotice: (
        await ctx.db
          .query("notifications")
          .withIndex("by_user", (q) => q.eq("userId", ids.reader))
          .collect()
      ).filter((row) => row.type === "task_assigned"),
    }));
    expect(rows.waiting?.remindedAt).toBeNumber();
    expect(rows.waiting?.read).toBe(false);
    for (const untouched of [rows.fresh, rows.answered, rows.done, rows.ancient]) {
      expect(untouched?.remindedAt).toBeUndefined();
    }
    expect(rows.reviewNotice).toHaveLength(1);
    expect(rows.reviewNotice[0]?.chatTarget).toBe(ids.review);

    // The same day again: nothing is due.
    expect(await t.mutation(internal._notifications.reminders.remindWaiting, {})).toEqual({
      mentions: 0,
      reviews: 0,
    });
  });
});
