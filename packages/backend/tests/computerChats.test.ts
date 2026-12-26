import { convexTest } from "convex-test";
import { describe, expect, test } from "bun:test";
import { hashComputerToken } from "@eva/shared/computerProtocol";
import { api, internal } from "../convex/_generated/api";
import schema from "../convex/schema";
import { modules } from "./_helpers/convexModules";
import { insertStandaloneSession } from "./_helpers/sessions";

const OWNER = "clerk|computer-owner";
const TEAMMATE = "clerk|computer-teammate";
const TOKEN = "a".repeat(64);

async function fixture() {
  const t = convexTest(schema, modules);
  const ids = await t.run(async (ctx) => {
    const ownerId = await ctx.db.insert("users", { clerkId: OWNER });
    const teammateId = await ctx.db.insert("users", { clerkId: TEAMMATE });
    const teamId = await ctx.db.insert("teams", { name: "Team", createdBy: ownerId, createdAt: 0 });
    for (const userId of [ownerId, teammateId]) {
      await ctx.db.insert("teamMembers", { teamId, userId, role: "member", joinedAt: 0 });
    }
    const repoId = await ctx.db.insert("githubRepos", {
      owner: "vvedantb",
      name: "eva",
      installationId: 1,
      connectedBy: ownerId,
      teamId,
    });
    const computerId = await ctx.db.insert("computers", {
      userId: ownerId,
      name: "Old laptop",
      tokenHash: await hashComputerToken(TOKEN),
      sealedToken: "sealed",
      createdAt: 0,
    });
    const sandboxId = `computer_${computerId}_eva-1`;
    const shared = { repoId, userId: ownerId, createdBy: ownerId, status: "closed" as const };
    const onComputer = await insertStandaloneSession(ctx.db, {
      ...shared,
      title: "Local",
      numId: 1,
      computerId,
      sandboxId,
    });
    const inCloud = await insertStandaloneSession(ctx.db, { ...shared, title: "Cloud", numId: 2 });
    const chatId = await ctx.db.insert("sessionChats", { sessionId: onComputer, repoId, userId: ownerId });
    return { repoId, computerId, sandboxId, onComputer, inCloud, chatId };
  });
  return {
    t,
    ...ids,
    owner: t.withIdentity({ subject: OWNER }),
    teammate: t.withIdentity({ subject: TEAMMATE }),
  };
}

describe("chats on a person's own computer", () => {
  test("a teammate opens the cloud chat but cannot see, open or drive the computer one", async () => {
    const { owner, teammate, repoId, sandboxId, onComputer, inCloud, chatId } = await fixture();
    expect((await owner.query(api.sessions.get, { id: onComputer }))?.title).toBe("Local");
    expect((await teammate.query(api.sessions.get, { id: inCloud }))?.title).toBe("Cloud");

    expect(await teammate.query(api.sessions.get, { id: onComputer })).toBeNull();
    expect(await teammate.query(api.sessions.getWork, { id: onComputer })).toBeNull();
    expect(await teammate.query(api.sessionChats.get, { chatId })).toBeNull();
    const listed = await teammate.query(api.sessions.list, { repoId });
    expect(listed.map((row) => row.title)).toEqual(["Cloud"]);
    await expect(teammate.mutation(api.sessions.startSandbox, { sessionId: onComputer })).rejects.toThrow(
      "Not authorized",
    );
    expect(await teammate.query(api.computers.ownsSandbox, { sandboxId })).toBe(false);
    expect(await owner.query(api.computers.ownsSandbox, { sandboxId })).toBe(true);
  });

  test("a teammate cannot see, use, rename or remove the computer", async () => {
    const { owner, teammate, repoId, computerId } = await fixture();
    expect(await teammate.query(api.computers.list, {})).toEqual([]);
    const refused = [
      () => teammate.mutation(api.computers.remove, { computerId }),
      () => teammate.mutation(api.computers.rename, { computerId, name: "Mine" }),
      () =>
        teammate.mutation(api.sessions.submitNewWork, { repoId, prompt: "hi", computerId, submit: { kind: "run" } }),
    ];
    for (const call of refused) await expect(call()).rejects.toThrow("Computer not found");
    expect(await owner.query(api.computers.list, {})).toHaveLength(1);
  });

  test("removing a computer ends its access and drops its waiting commands", async () => {
    const { t, owner, computerId } = await fixture();
    await t.mutation(internal.computers.enqueue, { computerId, request: new ArrayBuffer(1) });
    const before = await t.query(api.computers.inbox, { token: TOKEN });
    expect(before?.commands).toHaveLength(1);
    expect(await t.query(api.computers.inbox, { token: "b".repeat(64) })).toBeNull();
    await owner.mutation(api.computers.remove, { computerId });
    expect(await t.query(api.computers.inbox, { token: TOKEN })).toBeNull();
    expect(await t.run((ctx) => ctx.db.query("computerCommands").collect())).toEqual([]);
  });
});
