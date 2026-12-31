import { convexTest } from "convex-test";
import presenceTest from "@convex-dev/presence/test";
import { exportJWK, generateKeyPair } from "jose";
import { afterEach, beforeEach, describe, expect, test, vi } from "bun:test";
import { api, internal } from "../convex/_generated/api";
import type { Id } from "../convex/_generated/dataModel";
import { signPreviewCommentsToken } from "../convex/previewGrant";
import schema from "../convex/schema";
import { modules } from "./_helpers/convexModules";

const previousKey = process.env.PREVIEW_GRANT_PRIVATE_KEY;

beforeEach(async () => {
  vi.useFakeTimers({ toFake: ["setTimeout"] });
  const { privateKey } = await generateKeyPair("ES256", { extractable: true });
  process.env.PREVIEW_GRANT_PRIVATE_KEY = JSON.stringify(await exportJWK(privateKey));
});
afterEach(() => {
  vi.useRealTimers();
  if (previousKey === undefined) delete process.env.PREVIEW_GRANT_PRIVATE_KEY;
  else process.env.PREVIEW_GRANT_PRIVATE_KEY = previousKey;
});

async function fixture() {
  const t = convexTest(schema, modules);
  presenceTest.register(t);
  const ids = await t.run(async (ctx) => {
    const ana = await ctx.db.insert("users", { clerkId: "ana", firstName: "Ana", lastName: "Li" });
    const ben = await ctx.db.insert("users", { clerkId: "ben", firstName: "Ben" });
    const outsider = await ctx.db.insert("users", { clerkId: "out", firstName: "Out" });
    const teamId = await ctx.db.insert("teams", { name: "Eva", createdBy: ana, createdAt: 0 });
    for (const userId of [ana, ben]) {
      await ctx.db.insert("teamMembers", { teamId, userId, role: "member", joinedAt: 0 });
    }
    const repoId = await ctx.db.insert("githubRepos", {
      owner: "o", name: "r", installationId: 1, connectedBy: ana, teamId,
    });
    const chat = async () => {
      const sessionId = await ctx.db.insert("sessions", {
        workStatus: "in_progress", repoId, userId: ana, createdBy: ana, title: "S", status: "active",
      });
      return await ctx.db.insert("sessionChats", { sessionId, repoId, userId: ana });
    };
    return { ana, ben, outsider, chatId: await chat(), otherChatId: await chat() };
  });
  const token = (userId: Id<"users">, chatId = ids.chatId) =>
    signPreviewCommentsToken({ userId, chatId, sandboxId: "sbx" });
  const join = (userToken: string, page: string) =>
    t.mutation(api.previewPresence.heartbeatByToken, {
      token: userToken,
      roomId: page,
      sessionId: crypto.randomUUID(),
    });
  return { t, token, join, ...ids };
}

describe("direct preview link presence", () => {
  test("a viewer sees the other person's cursor on the same page and chat only", async () => {
    const f = await fixture();
    const [ana, ben, benElsewhere] = await Promise.all([
      f.token(f.ana), f.token(f.ben), f.token(f.ben, f.otherChatId),
    ]);
    const { roomToken } = await f.join(ana, "/home");
    await f.join(benElsewhere, "/home");
    await f.join(ben, "/settings");
    const list = () => f.t.query(api.previewPresence.listByToken, { token: ana, roomToken });
    expect(await list()).toEqual([]);

    await f.join(ben, "/home");
    await f.t.mutation(api.previewPresence.updateCursorByToken, {
      token: ben, roomId: "/home", x: 10, y: 20,
    });
    expect(await list()).toMatchObject([
      { userId: f.ben, online: true, data: { x: 10, y: 20, firstName: "Ben" } },
    ]);
  });

  test("an expired link or a user without access joins nothing", async () => {
    const f = await fixture();
    const nobody = { roomToken: "", sessionToken: "" };
    expect(await f.join("bad.token.value", "/home")).toEqual(nobody);
    expect(await f.join(await f.token(f.outsider), "/home")).toEqual(nobody);
  });

  test("the toolbar lists everyone else in the chat's preview", async () => {
    const f = await fixture();
    const report = (userId: Id<"users">) =>
      f.t.mutation(internal.previewPresence.viewersForUser, {
        userId, chatId: f.chatId, sessionId: crypto.randomUUID(),
      });
    expect(await report(f.ana)).toEqual([]);
    expect(await report(f.ben)).toMatchObject([{ id: f.ana, name: "Ana Li" }]);
  });
});
