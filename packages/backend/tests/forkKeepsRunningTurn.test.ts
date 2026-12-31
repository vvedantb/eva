import { convexTest } from "convex-test";
import { expect, test } from "bun:test";
import { internal } from "../convex/_generated/api";
import schema from "../convex/schema";
import { modules } from "./_helpers/convexModules";
import { insertStandaloneSession } from "./_helpers/sessions";

test("a turn that starts after the fork's check keeps its sandbox", async () => {
  const base = convexTest(schema, modules);
  const ids = await base.run(async (ctx) => {
    const userId = await ctx.db.insert("users", { clerkId: "clerk|fork-turn" });
    const repoId = await ctx.db.insert("githubRepos", {
      owner: "vvedantb",
      name: "fork-turn",
      installationId: 1,
      connectedBy: userId,
    });
    const sessionId = await insertStandaloneSession(ctx.db, {
      repoId,
      userId,
      title: "Source",
      status: "active",
      numId: 1,
      sandboxId: "sbx_source",
    });
    const chatId = await ctx.db.insert("sessionChats", {
      sessionId,
      repoId,
      userId,
    });
    return { repoId, sessionId, chatId };
  });
  const t = base.withIdentity({ subject: "clerk|fork-turn" });
  const { sessionId } = ids;
  const checked = await t.query(internal.sessions.getForkSource, { sessionId });
  expect(checked.hasOpenTurn).toBe(false);
  await t.run((ctx) =>
    ctx.db.insert("turns", {
      entityId: ids.chatId,
      sessionId,
      streamingEntityId: String(ids.chatId),
      state: "running",
      open: true,
      turnStartedAt: Date.now(),
      leaseExpiresAt: Date.now() + 60_000,
      leaseGeneration: 1,
      model: "claude:sonnet",
      repoId: ids.repoId,
    }),
  );
  const stop = await t
    .mutation(internal.sessions.parkForkSource, { sessionId })
    .then(() => "stopped", () => "refused");
  const session = await t.run((ctx) => ctx.db.get(sessionId));
  expect([stop, session?.status]).toEqual(["refused", "active"]);
});
