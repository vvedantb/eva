import { convexTest } from "convex-test";
import * as Ai from "ai";
import { describe, expect, mock, test, vi } from "bun:test";
import { api, internal } from "../convex/_generated/api";
import schema from "../convex/schema";
import { insertStandaloneSession } from "../convex/_sessions/sessionTask";
import { modules } from "./_helpers/convexModules";

const TIMEOUT_MS = 30_000;
const OWNER = "clerk|title-owner";

const generateText = vi.fn(async () => {
  // A real model call takes time; the other run starts meanwhile.
  await new Promise((resolve) => setTimeout(resolve, 20));
  return { text: "Fix the checkout total" };
});
const actualAi = { ...Ai };
mock.module("ai", () => ({ ...actualAi, generateText }));

async function fixture() {
  const t = convexTest(schema, modules);
  const sessionId = await t.run(async (ctx) => {
    const userId = await ctx.db.insert("users", { clerkId: OWNER });
    const repoId = await ctx.db.insert("githubRepos", {
      owner: "vvedantb",
      name: "eva",
      installationId: 1,
      connectedBy: userId,
    });
    const sessionId = await insertStandaloneSession(ctx.db, {
      repoId,
      userId,
      title: "Untitled work",
      status: "active",
      numId: 1,
    });
    const chatId = await ctx.db.insert("sessionChats", {
      sessionId,
      repoId,
      userId,
    });
    await ctx.db.insert("messages", {
      parentId: chatId,
      role: "user",
      content: "The checkout total is wrong when a promo applies.",
      timestamp: 1_000,
    });
    return sessionId;
  });
  return { t, sessionId, owner: t.withIdentity({ subject: OWNER }) };
}

describe("session title regeneration", () => {
  test(
    "two regenerations at once run the model once",
    async () => {
      generateText.mockClear();
      const f = await fixture();
      const results = await Promise.allSettled([
        f.owner.action(api.textGen.regenerateSessionTitle, {
          sessionId: f.sessionId,
        }),
        f.owner.action(api.textGen.regenerateSessionTitle, {
          sessionId: f.sessionId,
        }),
      ]);
      expect(results.map((result) => result.status).sort()).toEqual([
        "fulfilled",
        "rejected",
      ]);
      expect(generateText).toHaveBeenCalledTimes(1);
      const session = await f.t.run(async (ctx) => ctx.db.get(f.sessionId));
      expect(session?.title).toBe("Fix the checkout total");
      expect(session?.titleRegeneration).toBeUndefined();
    },
    TIMEOUT_MS,
  );

  test(
    "a stale run finishing late leaves the newer run's hold and title alone",
    async () => {
      const f = await fixture();
      const mark = (token: string) =>
        f.t.mutation(internal.sessions.markTitleRegenerating, {
          sessionId: f.sessionId,
          token,
        });
      expect(await mark("stale")).toBe(true);
      expect(await mark("second")).toBe(false);
      await f.t.run(async (ctx) =>
        ctx.db.patch(f.sessionId, { titleRegeneration: { startedAt: 0 } }),
      );
      expect(await mark("fresh")).toBe(true);

      await f.t.mutation(internal.sessions.applyRegeneratedTitle, {
        sessionId: f.sessionId,
        token: "stale",
        title: "Stale title",
      });
      const session = await f.t.run(async (ctx) => ctx.db.get(f.sessionId));
      expect(session?.title).toBe("Untitled work");
      expect(session?.titleRegeneration).toBeDefined();
    },
    TIMEOUT_MS,
  );
});
