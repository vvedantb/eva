import { convexTest } from "convex-test";
import sendgrid from "@sendgrid/mail";
import { afterEach, beforeEach, describe, expect, spyOn, test } from "bun:test";
import { internal } from "../convex/_generated/api";
import schema from "../convex/schema";
import { modules } from "./_helpers/convexModules";
import { stubEnv, unstubAllEnvs } from "./_helpers/env";

const TIMEOUT_MS = 30_000;

let sends = 0;

beforeEach(() => {
  sends = 0;
  stubEnv("SENDGRID_API_KEY", "test");
  stubEnv("SENDGRID_FROM_EMAIL", "eva@example.com");
  stubEnv("SENDGRID_DEV_TEST_EMAIL", "dev@example.com");
  stubEnv("WEB_APP_URL", "https://eva.test");
  spyOn(sendgrid, "setApiKey").mockImplementation(() => undefined);
  spyOn(sendgrid, "send").mockImplementation(async () => {
    sends += 1;
    // A real send takes time; the other sender runs meanwhile.
    await new Promise((resolve) => setTimeout(resolve, 20));
    const accepted = { statusCode: 202, body: {}, headers: {} };
    return [{ ...accepted, toString: () => "202" }, {}];
  });
});
afterEach(() => {
  unstubAllEnvs();
});

async function fixture() {
  const t = convexTest(schema, modules);
  const ids = await t.run(async (ctx) => {
    const userId = await ctx.db.insert("users", {
      clerkId: "clerk|claim",
      email: "ada@example.com",
    });
    const insert = (title: string) =>
      ctx.db.insert("notifications", {
        userId,
        type: "task_assigned",
        title,
        read: false,
        createdAt: Date.now(),
      });
    return { userId, first: await insert("One"), second: await insert("Two") };
  });
  const rows = () =>
    t.run(async (ctx) => [
      await ctx.db.get(ids.first),
      await ctx.db.get(ids.second),
    ]);
  return { t, ...ids, rows };
}

describe("notification email claim", () => {
  test(
    "two instant sends scheduled for one burst email it once",
    async () => {
      const f = await fixture();
      for (const notificationId of [f.first, f.second]) {
        await f.t.mutation(internal.notifications.setUrgency, {
          notificationId,
          urgency: "high",
        });
      }
      const jobs = await f.t.run(async (ctx) =>
        (await ctx.db.system.query("_scheduled_functions").collect()).filter(
          (job) => job.name.startsWith("notificationEmail:sendUnreadForUser"),
        ),
      );
      expect(jobs).toHaveLength(2);

      await Promise.all(
        jobs.map(() =>
          f.t.action(internal.notificationEmail.sendUnreadForUser, {
            userId: f.userId,
          }),
        ),
      );
      expect(sends).toBe(1);
      for (const row of await f.rows()) expect(row?.emailedAt).toBeNumber();
    },
    TIMEOUT_MS,
  );

  test(
    "the digest and an instant send racing email each row once",
    async () => {
      const f = await fixture();
      await Promise.all([
        f.t.action(internal.notificationEmail.sendUnreadForUser, {
          userId: f.userId,
        }),
        f.t.action(internal.notificationDigest.sendDailyDigests, {}),
      ]);
      expect(sends).toBe(1);
    },
    TIMEOUT_MS,
  );

  test(
    "a claim left by a crashed send expires and the rows send again",
    async () => {
      const f = await fixture();
      await f.t.run(async (ctx) => {
        for (const id of [f.first, f.second]) {
          await ctx.db.patch(id, {
            emailClaimToken: "crashed",
            emailClaimedAt: Date.now() - 60 * 60 * 1000,
          });
        }
      });
      await f.t.action(internal.notificationEmail.sendUnreadForUser, {
        userId: f.userId,
      });
      expect(sends).toBe(1);
      for (const row of await f.rows()) expect(row?.emailedAt).toBeNumber();
    },
    TIMEOUT_MS,
  );
});
