import { convexTest } from "convex-test";
import { describe, expect, test } from "bun:test";
import { api, internal } from "../convex/_generated/api";
import schema from "../convex/schema";
import { modules } from "./_helpers/convexModules";
import { insertStandaloneSession } from "./_helpers/sessions";

const TIMEOUT_MS = 30_000;
const CLERK_ID = "clerk|session-chat-reads";

async function fixture() {
  const t = convexTest(schema, modules);
  const ids = await t.run(async (ctx) => {
    const userId = await ctx.db.insert("users", {
      clerkId: CLERK_ID,
    });
    const repoId = await ctx.db.insert("githubRepos", {
      owner: "vvedantb",
      name: "eva",
      installationId: 1,
      connectedBy: userId,
    });
    const sessionId = await insertStandaloneSession(ctx.db, {
      repoId,
      userId,
      title: "Seed invoices",
      status: "active",
      numId: 1,
      sandboxId: "sbx_1",
      branchName: "eva/session-1",
    });
    const mainChatId = await ctx.db.insert("sessionChats", {
      sessionId,
      repoId,
      userId,
    });
    const sideChatId = await ctx.db.insert("sessionChats", {
      sessionId,
      repoId,
      userId,
    });
    await ctx.db.insert("messages", {
      parentId: mainChatId,
      role: "user",
      userId,
      content: "Seed the invoices table",
      timestamp: 1_000,
    });
    await ctx.db.insert("messages", {
      parentId: mainChatId,
      role: "assistant",
      content: "Seeded 12 invoices.",
      timestamp: 2_000,
      beforeSha: "aaa",
      afterSha: "bbb",
    });
    await ctx.db.insert("messages", {
      parentId: sideChatId,
      role: "user",
      content: "Add a test",
      timestamp: 3_000,
    });
    await ctx.db.insert("messages", {
      parentId: sideChatId,
      role: "assistant",
      content: "Added a test.",
      timestamp: 4_000,
      beforeSha: "bbb",
      afterSha: "ccc",
    });
    return { userId, repoId, sessionId, mainChatId, sideChatId };
  });
  return { t, asUser: t.withIdentity({ subject: CLERK_ID }), ...ids };
}

describe("session reads go through its chats", () => {
  test(
    "title regeneration reads the Main chat",
    async () => {
      const f = await fixture();
      const context = await f.t.query(internal.sessions.getTitleContext, {
        sessionId: f.sessionId,
      });
      expect(context?.messages.map((message) => message.content)).toEqual([
        "Seed the invoices table",
        "Seeded 12 invoices.",
      ]);
    },
    TIMEOUT_MS,
  );

  test(
    "sidebar preview reads the Main chat's first user message",
    async () => {
      const f = await fixture();
      expect(
        await f.asUser.query(api.sessions.getFirstMessagePreview, {
          id: f.sessionId,
        }),
      ).toBe("Seed the invoices table");
    },
    TIMEOUT_MS,
  );

  test(
    "the seeded-restore alert lands in the Main chat",
    async () => {
      const f = await fixture();
      await f.t.mutation(internal._chat.seededRestoreAlert.insert, {
        parentId: f.sessionId,
        error: "pg_restore failed",
      });
      const alerts = await f.t.run(async (ctx) =>
        (
          await ctx.db
            .query("messages")
            .withIndex("by_parent", (q) => q.eq("parentId", f.mainChatId))
            .collect()
        ).filter((message) => message.isSystemAlert === true),
      );
      expect(alerts).toHaveLength(1);
      expect(alerts[0]?.errorDetail).toBe("pg_restore failed");
    },
    TIMEOUT_MS,
  );
});
