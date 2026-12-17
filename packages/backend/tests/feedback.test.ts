import { convexTest } from "convex-test";
import { describe, expect, test } from "bun:test";
import { api, internal } from "../convex/_generated/api";
import { EXTERNAL_FEEDBACK_DAILY_LIMIT } from "../convex/feedback";
import schema from "../convex/schema";
import { modules } from "./_helpers/convexModules";

const SENDER = "clerk|feedback-sender";
const OTHER = "clerk|feedback-other";
const ADMIN = "clerk|feedback-admin";

async function fixture() {
  const t = convexTest(schema, modules);
  const senderId = await t.run(async (ctx) => {
    await ctx.db.insert("users", { clerkId: OTHER });
    await ctx.db.insert("users", { clerkId: ADMIN, isAdmin: true });
    return ctx.db.insert("users", { clerkId: SENDER });
  });
  const send = () =>
    t.mutation(internal.feedback.createExternalFromAgent, {
      userId: senderId,
      sentiment: "negative",
      comment: "The sandbox never started.",
    });
  return { t, send };
}

describe("feedback from outside Eva", () => {
  test("only the sender and an admin see it, and only they can remove it", async () => {
    const { t, send } = await fixture();
    const stored = await send();
    if (stored.status !== "created") throw new Error("not stored");

    const seenBy = async (clerkId: string) =>
      (await t.withIdentity({ subject: clerkId }).query(api.feedback.list, {}))
        .map((row) => `${row._id}:${row.source.kind}`);
    const expected = [`${stored.feedbackId}:external`];
    expect(await seenBy(SENDER)).toEqual(expected);
    expect(await seenBy(ADMIN)).toEqual(expected);
    expect(await seenBy(OTHER)).toEqual([]);

    await expect(
      t
        .withIdentity({ subject: OTHER })
        .mutation(api.feedback.remove, { feedbackId: stored.feedbackId }),
    ).rejects.toThrow();
    await t
      .withIdentity({ subject: ADMIN })
      .mutation(api.feedback.remove, { feedbackId: stored.feedbackId });
    expect(await seenBy(SENDER)).toEqual([]);
  });

  test("stops at the daily limit", async () => {
    const { send } = await fixture();
    for (let i = 0; i < EXTERNAL_FEEDBACK_DAILY_LIMIT; i++) {
      expect((await send()).status).toBe("created");
    }
    expect(await send()).toEqual({ status: "rate_limited" });
  });
});
