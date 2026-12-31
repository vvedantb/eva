import { convexTest } from "convex-test";
import { describe, expect, test } from "bun:test";
import { api, internal } from "../convex/_generated/api";
import { createNotification } from "../convex/notifications";
import type { Id } from "../convex/_generated/dataModel";
import schema from "../convex/schema";
import { modules } from "./_helpers/convexModules";


const TIMEOUT_MS = 30_000;
const CLERK_ID = "clerk|notification-urgency";

type Urgency = "low" | "normal" | "high";

async function fixture() {
  const t = convexTest(schema, modules);
  const ids = await t.run(async (ctx) => {
    const userId = await ctx.db.insert("users", {
      clerkId: CLERK_ID,
      email: "ada@example.com",
      fullName: "Ada Lovelace",
    });
    const mention = (title: string, urgency: Urgency | undefined) =>
      ctx.db.insert("notifications", {
        userId,
        type: "mention" as const,
        title,
        read: false,
        createdAt: Date.now(),
        urgency,
      });
    return {
      userId,
      high: await mention("high mention", "high"),
      normal: await mention("normal mention", "normal"),
      low: await mention("low mention", "low"),
      unrouted: await mention("unrouted mention", undefined),
      assigned: await ctx.db.insert("notifications", {
        userId,
        type: "task_assigned" as const,
        title: "assigned",
        read: false,
        createdAt: Date.now(),
      }),
    };
  });
  return { t, ...ids };
}

async function urgencyOf(
  t: Awaited<ReturnType<typeof fixture>>["t"],
  id: Id<"notifications">,
): Promise<Urgency | null> {
  return t.run(async (ctx) => (await ctx.db.get(id))?.urgency ?? null);
}

describe("notification urgency", () => {
  test("the toast cursor skips history and delivers bursts and delayed routing to the owner", async () => {
    const f = await fixture();
    const viewer = f.t.withIdentity({ subject: CLERK_ID });
    const feed = (since: number | null) => viewer.query(api.notifications.toastFeed, { since });
    expect(await feed(null)).toEqual({ since: 0, notifications: [] });
    await f.t.run(async ({ db }) => {
      await db.patch(f.assigned, { toastAt: 1 });
      await db.patch(f.high, { toastAt: 2 });
      await db.patch(f.normal, { toastAt: 2 });
    });
    const opened = await feed(null);
    expect(opened.since).toBe(2);
    expect(opened.notifications.map(n => n._id)).toEqual([f.normal, f.high]);
    const burst = await f.t.run(async ctx => {
      const other = await ctx.db.insert("users", { clerkId: "other" });
      await createNotification(ctx, { userId: other, title: "Other user" });
      await createNotification(ctx, { userId: f.userId, title: "Quiet", type: "status_changed" });
      const first = await createNotification(ctx, { userId: f.userId, title: "First" });
      const second = await createNotification(ctx, { userId: f.userId, title: "Second" });
      return [second, first];
    });
    const arrived = await feed(opened.since);
    expect(arrived.notifications.map(n => n._id)).toEqual([...burst, f.normal, f.high]);
    await f.t.mutation(internal.notifications.setUrgency, {
      notificationId: f.unrouted, urgency: "high",
    });
    const routed = await feed(arrived.since);
    expect(routed.notifications.map(n => n._id)).toContain(f.unrouted);
    await viewer.mutation(api.notifications.archiveMany, { ids: burst });
    expect((await feed(arrived.since)).notifications.map(n => n._id)).toEqual([f.unrouted]);
    await f.t.mutation(internal.notifications.setUrgency, {
      notificationId: f.unrouted, urgency: "low",
    });
    expect((await feed(arrived.since)).notifications).toEqual([]);
  }, TIMEOUT_MS);

  test(
    "the instant email takes high and unrouted mentions and leaves the rest",
    async () => {
      const f = await fixture();
      const data = await f.t.query(
        internal.notifications.getUnreadEmailableForUser,
        { userId: f.userId },
      );

      expect(data).not.toBeNull();
      const titles = (data?.notifications ?? []).map((n) => n.title);
      expect(titles).toContain("high mention");
      expect(titles).toContain("unrouted mention");
      expect(titles).not.toContain("normal mention");
      expect(titles).not.toContain("low mention");
      expect(titles).toContain("assigned");
    },
    TIMEOUT_MS,
  );

  test(
    "the daily digest drops low urgency and keeps everything else",
    async () => {
      const f = await fixture();
      const recipients = await f.t.query(
        internal.notifications.getDigestRecipients,
        { since: 0 },
      );

      const titles = (recipients[0]?.notifications ?? []).map((n) => n.title);
      expect(titles).toContain("high mention");
      expect(titles).toContain("normal mention");
      expect(titles).toContain("unrouted mention");
      expect(titles).toContain("assigned");
      expect(titles).not.toContain("low mention");
    },
    TIMEOUT_MS,
  );

  test(
    "setUrgency records the routing decision on the row",
    async () => {
      const f = await fixture();
      expect(await urgencyOf(f.t, f.unrouted)).toBeNull();

      await f.t.mutation(internal.notifications.setUrgency, {
        notificationId: f.unrouted,
        urgency: "high",
      });
      expect(await urgencyOf(f.t, f.unrouted)).toBe("high");

      await f.t.mutation(internal.notifications.setUrgency, {
        notificationId: f.unrouted,
        urgency: "low",
      });
      const data = await f.t.query(
        internal.notifications.getUnreadEmailableForUser,
        { userId: f.userId },
      );
      expect((data?.notifications ?? []).map((n) => n.title)).not.toContain(
        "unrouted mention",
      );
    },
    TIMEOUT_MS,
  );

  test(
    "setUrgency on a deleted row is a no-op rather than a throw",
    async () => {
      const f = await fixture();
      await f.t.run(async (ctx) => ctx.db.delete(f.low));
      await expect(
        f.t.mutation(internal.notifications.setUrgency, {
          notificationId: f.low,
          urgency: "high",
        }),
      ).resolves.toBeNull();
    },
    TIMEOUT_MS,
  );
});
