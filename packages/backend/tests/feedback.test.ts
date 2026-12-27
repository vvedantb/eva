import { convexTest } from "convex-test";
import { describe, expect, test } from "bun:test";
import { api, internal } from "../convex/_generated/api";
import { EXTERNAL_FEEDBACK_DAILY_LIMIT } from "../convex/feedback";
import { mcpClientName } from "../convex/mcp/toolShared";
import { feedbackSourceLabel } from "@eva/shared/chatFeedback";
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
      client: "claude-code",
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
        .map((row) => `${row._id}:${feedbackSourceLabel(row.source)}`);
    const expected = [`${stored.feedbackId}:Outside Eva · claude-code`];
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

  test("the client name is the User-Agent product, without version", () => {
    expect(mcpClientName("claude-code/2.1.0 (cli)")).toBe("claude-code");
    expect(mcpClientName("Cursor/1.4 node")).toBe("cursor");
    expect(mcpClientName(null)).toBeUndefined();
    expect(mcpClientName("  ")).toBeUndefined();
  });

  test("stops at the daily limit", async () => {
    const { send } = await fixture();
    for (let i = 0; i < EXTERNAL_FEEDBACK_DAILY_LIMIT; i++) {
      expect((await send()).status).toBe("created");
    }
    expect(await send()).toEqual({ status: "rate_limited" });
  });
});

test("an admin sees feedback from a chat they cannot open", async () => {
  const { t } = await fixture();
  await t.run(async (ctx) => {
    const sender = await ctx.db
      .query("users")
      .filter((q) => q.eq(q.field("clerkId"), SENDER))
      .unique();
    if (!sender) throw new Error("no sender");
    const repoId = await ctx.db.insert("githubRepos", {
      owner: "acme",
      name: "web",
      installationId: 1,
      connectedBy: sender._id,
    });
    const sessionId = await ctx.db.insert("sessions", {
      repoId,
      userId: sender._id,
      title: "Private chat",
      status: "active",
    });
    await ctx.db.insert("feedback", {
      sourceKind: "session",
      sourceSessionId: sessionId,
      parentId: sessionId,
      repoId,
      userId: sender._id,
      author: "agent",
      sentiment: "negative",
      createdAt: Date.now(),
    });
  });

  const seenBy = async (clerkId: string) =>
    (await t.withIdentity({ subject: clerkId }).query(api.feedback.list, {}))
      .map((row) => row.canOpen);
  expect(await seenBy(SENDER)).toEqual([true]);
  expect(await seenBy(ADMIN)).toEqual([false]);
  expect(await seenBy(OTHER)).toEqual([]);
});
