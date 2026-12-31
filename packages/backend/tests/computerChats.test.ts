import { convexTest } from "convex-test";
import { computerOfflineMessage } from "../convex/_computers/offline";
import presence from "@convex-dev/presence/test";
import workflow from "@convex-dev/workflow/test";
import { afterEach, beforeEach, describe, expect, test, vi } from "bun:test";
import {
  COMPUTER_OFFLINE_MS,
  NEW_COMPUTER_NAME,
  hashComputerToken,
  sealForComputer,
  type ComputerReply,
} from "@eva/shared/computerProtocol";
import { encryptValue } from "../convex/encryption";
import { computerRoom, livePlace, type RunPlace } from "@eva/shared/computers";
import { z } from "zod";
import { withoutHiddenChats } from "../convex/mcp/privateChats";
import { defineTool } from "../convex/mcp/registry";
import { api, internal } from "../convex/_generated/api";
import { EVA_MCP_CLAIM } from "../convex/_auth/sandboxIdentity";
import { SANDBOX_JWT_ISSUER } from "../convex/sandboxAuthConfig";
import schema from "../convex/schema";
import { modules } from "./_helpers/convexModules";
import { insertStandaloneSession } from "./_helpers/sessions";

const OWNER = "clerk|computer-owner";
const TEAMMATE = "clerk|computer-teammate";
const TOKEN = "a".repeat(64);

async function fixture() {
  const t = convexTest(schema, modules);
  workflow.register(t);
  presence.register(t);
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
    return { ownerId, teammateId, repoId, computerId, sandboxId, onComputer, inCloud, chatId };
  });
  return {
    t,
    ...ids,
    owner: t.withIdentity({ subject: OWNER }),
    teammate: t.withIdentity({ subject: TEAMMATE }),
  };
}

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["setTimeout"] });
});

afterEach(() => {
  vi.useRealTimers();
});

describe("chats on a person's own computer", () => {
  test("shared Board totals keep a completed computer chat private", async () => {
    const { t, owner, teammate, onComputer, repoId } = await fixture();
    await t.run(({ db }) => db.patch(onComputer, { workStatus: "done" }));
    await t.mutation(internal.migrations.backfillRepoTaskTags, {});
    const args = {
      repoIds: [repoId], column: "done" as const, q: "", user: "all", tags: [],
      timeRange: "all" as const, sortField: "updated" as const, sortDir: "desc" as const, now: Date.now(),
    };
    expect((await owner.query(api.sessions.countBoard, args)).count).toBe(1);
    expect((await teammate.query(api.sessions.countBoard, args)).count).toBe(0);
  });

  test("a teammate cannot send a question from the chat, and answers only what its agent asked", async () => {
    const { t, owner, teammate, ownerId, onComputer } = await fixture();
    const teammateId = await t.run(async (ctx) => {
      const user = await ctx.db.query("users").filter((q) => q.eq(q.field("clerkId"), TEAMMATE)).unique();
      if (!user) throw new Error("no teammate");
      return user._id;
    });
    const otherId = await t.run(async (ctx) => {
      const team = await ctx.db.query("teams").first();
      if (!team) throw new Error("no team");
      const userId = await ctx.db.insert("users", { clerkId: "clerk|other" });
      await ctx.db.insert("teamMembers", { teamId: team._id, userId, role: "member", joinedAt: 0 });
      return userId;
    });
    const question = {
      sourceKind: "session" as const,
      sourceId: onComputer,
      question: "Which colour do we use?",
      context: "The button needs a colour before the release.",
      topicKey: "colour",
    };
    expect(await teammate.mutation(api.routedThreads.ask, { ...question, assigneeUserIds: [otherId] })).toEqual({
      ok: false,
      error: "Source chat was not found.",
    });

    const asked = await owner.mutation(api.routedThreads.ask, { ...question, assigneeUserIds: [teammateId] });
    if (!asked.ok) throw new Error(asked.error);
    const { threadId } = asked;
    const other = t.withIdentity({ subject: "clerk|other" });
    await expect(other.query(api.routedThreads.listMessages, { threadId })).rejects.toThrow("Not authorized");
    await expect(other.query(api.routedThreads.get, { id: threadId })).rejects.toThrow("Not authorized");
    expect(await teammate.query(api.routedThreads.listMessages, { threadId })).toHaveLength(1);
    await teammate.mutation(api.routedThreads.reply, { threadId, body: "Blue" });
    const queued = await t.run((ctx) => ctx.db.query("queuedMessages").collect());
    expect(queued.map(({ userId }) => userId)).toEqual([ownerId]);
    await expect(teammate.mutation(api.routedThreads.reply, { threadId, body: "Now do this" })).rejects.toThrow(
      "already answered",
    );
  });

  test("a computer that comes back hears which sandboxes closed while it was away", async () => {
    const { t } = await fixture();
    const beat = { token: TOKEN, setup: { kind: "ready" as const } };
    expect(await t.mutation(api.computers.heartbeat, beat)).toEqual(["eva-1"]);
    expect(await t.mutation(api.computers.heartbeat, beat)).toEqual([]);
  });

  test("usage updates leave the computer and its command inbox stable until removal", async () => {
    const { t, owner, computerId } = await fixture();
    const beat = { token: TOKEN, setup: { kind: "ready" as const } };
    await t.run(({ db }) => db.patch(computerId, { lastSeenAt: Date.now() }));
    expect(await t.mutation(api.computers.heartbeat, beat)).toEqual([]);
    const linked = await t.run(({ db }) => db.get(computerId));
    const reportId = linked?.reportId;
    if (!reportId) throw new Error("Missing report");
    const inbox = await t.query(api.computers.inbox, { token: TOKEN });
    const usage = { cpuPercent: 37, memoryUsedGb: 8 };
    await t.mutation(api.computers.heartbeat, { ...beat, usage });
    expect(await t.run(({ db }) => db.get(computerId))).toEqual(linked);
    expect(await t.query(api.computers.inbox, { token: TOKEN })).toEqual(inbox);
    const report = await t.run(({ db }) => db.get(reportId));
    expect(report?.usage).toEqual(usage);
    await t.mutation(internal.computers.expireCommands, {});
    expect((await owner.query(api.computers.list, {}))[0]).toMatchObject({ usage, lastSeenAt: report?.lastSeenAt });
    expect(await t.query(internal.computers.getForTransport, { id: computerId })).toMatchObject({
      lastSeenAt: report?.lastSeenAt,
    });
    await owner.mutation(api.computers.remove, { computerId });
    expect(await t.run(({ db }) => db.get(reportId))).toBeNull();
    expect(await t.query(api.computers.inbox, { token: TOKEN })).toMatchObject({ kind: "removed" });
  });

  test("a sandbox on a computer that is off is deleted later, unless the computer was removed", async () => {
    const { t, owner, repoId, computerId, sandboxId } = await fixture();
    const target = { sandboxId, repoId };
    const tries = async () => {
      const jobs = await t.run((ctx) => ctx.db.system.query("_scheduled_functions").collect());
      return jobs.filter(({ name }) => name === "sandbox:deleteSandbox").map(({ args }) => args[0]);
    };
    await t.action(internal.sandbox.deleteSandbox, target);
    expect(await tries()).toEqual([target]);
    await owner.mutation(api.computers.remove, { computerId });
    await t.action(internal.sandbox.deleteSandbox, target);
    expect(await tries()).toEqual([target]);
  });

  test("a delete that the computer's Docker refuses is tried again later", async () => {
    vi.useRealTimers();
    process.env.ENCRYPTION_KEY ??= "0".repeat(64);
    const { t, repoId, computerId, sandboxId } = await fixture();
    const sealedToken = await encryptValue(TOKEN);
    await t.run((ctx) => ctx.db.patch(computerId, { sealedToken, lastSeenAt: Date.now() }));
    const target = { sandboxId, repoId };
    const attempt = async (reply: ComputerReply) => {
      const deletion = t.action(internal.sandbox.deleteSandbox, target);
      const waiting = async () => await t.run((ctx) => ctx.db.query("computerCommands").first());
      let command = await waiting();
      while (!command) {
        await new Promise((resolve) => setTimeout(resolve, 10));
        command = await waiting();
      }
      await t.mutation(api.computers.claim, { token: TOKEN, id: command._id });
      const sealed = await sealForComputer(TOKEN, reply);
      await t.mutation(api.computers.answer, { token: TOKEN, id: command._id, reply: sealed });
      await deletion;
      const jobs = await t.run((ctx) => ctx.db.system.query("_scheduled_functions").collect());
      return jobs.filter(({ name }) => name === "sandbox:deleteSandbox").map(({ args }) => args[0]);
    };
    expect(await attempt({ kind: "gone" })).toEqual([]);
    expect(await attempt({ kind: "failed", message: "device or resource busy" })).toEqual([target]);
  });

  test("a teammate opens the cloud chat but cannot see, open or drive the computer one", async () => {
    const { owner, teammate, repoId, sandboxId, onComputer, inCloud, chatId } = await fixture();
    expect((await owner.query(api.sessions.get, { id: onComputer }))?.title).toBe("Local");
    expect((await teammate.query(api.sessions.get, { id: inCloud }))?.title).toBe("Cloud");

    expect(await teammate.query(api.sessions.get, { id: onComputer })).toBeNull();
    expect(await teammate.query(api.sessions.getWork, { id: onComputer })).toBeNull();
    expect(await teammate.query(api.sessionChats.get, { chatId })).toBeNull();
    const listed = await teammate.query(api.sessions.list, { repoId });
    expect(listed.map((row) => row.title)).toEqual(["Cloud"]);
    const everyones = await teammate.query(api.sessions.listEveryone, { repoId });
    expect(everyones.map((row) => row.title)).toEqual(["Cloud"]);
    await expect(teammate.mutation(api.sessions.startSandbox, { sessionId: onComputer })).rejects.toThrow(
      "Not authorized",
    );
    expect(await teammate.query(internal.sandboxHeal.canReach, { sandboxId, repoId })).toBe(false);
    expect(await owner.query(internal.sandboxHeal.canReach, { sandboxId, repoId })).toBe(true);
  });

  test("a chat and a project say which machine they run on, but not to a teammate of the computer's owner", async () => {
    const { t, owner, teammate, ownerId, repoId, onComputer, inCloud } = await fixture();
    const projectId = await t.run(async (ctx) => {
      const id = await ctx.db.insert("projects", { repoId, userId: ownerId, title: "Project", rawInput: "" });
      await ctx.db.insert("sessions", {
        repoId,
        userId: ownerId,
        title: "Project",
        status: "active",
        coordinatorOf: id,
        sandboxId: "boat_1",
      });
      return id;
    });
    const seenBy = (user: typeof owner, id: typeof onComputer | typeof projectId) =>
      user.query(api.sessions.machine, { id });

    expect(await seenBy(owner, onComputer)).toEqual({ kind: "computer", computer: { name: "Old laptop" } });
    expect(await seenBy(teammate, onComputer)).toBeNull();
    expect(await seenBy(owner, projectId)).toEqual({ kind: "cloud", provider: "boat" });

    await t.run((ctx) => ctx.db.patch(repoId, { sandboxProvider: "agent37" }));
    expect(await seenBy(teammate, inCloud)).toEqual({ kind: "cloud", provider: "agent37" });
    await t.run((ctx) => ctx.db.patch(inCloud, { sandboxId: "made-before-the-change" }));
    expect(await seenBy(owner, inCloud)).toEqual({ kind: "cloud", provider: "vercel" });
  });

  test("no other door to the chat opens for a teammate: its number, messages, queue, questions, title or preview", async () => {
    const { t, owner, teammate, ownerId, repoId, sandboxId, onComputer, chatId } = await fixture();
    const queuedId = await t.run(async (ctx) => {
      await ctx.db.insert("pendingQuestions", {
        entityId: chatId,
        toolUseId: "ask",
        payload: "[]",
        createdAt: 0,
      });
      return await ctx.db.insert("queuedMessages", {
        parentId: chatId,
        content: "next",
        createdAt: 0,
        order: 0,
        userId: ownerId,
      });
    });
    const target = String(onComputer);
    const reads = (person: typeof owner) => [
      person.query(api.sessions.getByNumId, { repoId, numId: 1 }),
      person.query(api.chats.get, { target }),
      person.query(api.queuedMessages.listByParent, { parentId: chatId }).then((rows) => rows[0] ?? null),
      person.query(api.pendingQuestions.getActive, { entityId: chatId }),
      person.query(api.sandboxWake.getWakeTarget, { kind: "session", id: target }),
      person.query(api.sessions.canOpen, { id: onComputer }).then((allowed) => allowed || null),
    ];
    for (const seen of await Promise.all(reads(owner))) expect(seen).not.toBeNull();
    for (const seen of await Promise.all(reads(teammate))) expect(seen).toBeNull();

    const refused = [
      () => teammate.mutation(api.chats.send, { target, message: "hi", timeZone: "UTC" }),
      () => teammate.mutation(api.queuedMessages.update, { id: queuedId, content: "mine" }),
      () => teammate.mutation(api.queuedMessages.remove, { id: queuedId }),
      () =>
        teammate.mutation(api.sandboxGit.reportBranch, {
          target: { kind: "session", sessionId: onComputer },
          branch: "mine",
        }),
      () => teammate.action(api.textGen.suggestSessionTitle, { sessionId: onComputer }),
      () =>
        teammate.action(api.pty.connectPty, {
          owner: { kind: "session", sessionId: onComputer },
          cols: 80,
          rows: 24,
        }),
      () => teammate.query(api.sandboxWake.iframeAccess, { sandboxId, repoId }),
    ];
    for (const call of refused) await expect(call()).rejects.toThrow("Not authorized");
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

  test("an answer without the computer's token, or to no command, leaves stored files alone", async () => {
    const { t, computerId } = await fixture();
    const file = await t.run((ctx) => ctx.storage.store(new Blob(["someone's file"])));
    const id = await t.mutation(internal.computers.enqueue, { computerId, request: new ArrayBuffer(1) });
    const reply = new ArrayBuffer(1);
    await t.mutation(api.computers.answer, { token: "b".repeat(64), id, reply });
    await t.mutation(api.computers.answer, { token: TOKEN, id, reply });
    expect(await t.query(internal.computers.commandState, { id })).toEqual({ kind: "waiting" });

    const post = (token: string) =>
      t.fetch(`/computer/answer?command=${id}`, {
        method: "POST",
        headers: { Authorization: `Bearer ${token}` },
        body: "sealed",
      });
    expect((await post(TOKEN)).status).toBe(404);
    await t.mutation(api.computers.claim, { token: TOKEN, id });
    expect((await post("b".repeat(64))).status).toBe(404);
    expect((await post(TOKEN)).status).toBe(204);
    expect((await t.query(internal.computers.commandState, { id }))?.kind).toBe("answeredInFile");
    expect(await t.run((ctx) => ctx.db.system.get("_storage", file))).not.toBeNull();
  });

  test("the owner sees the awake chats of a computer with its live name, and a teammate sees none", async () => {
    const { t, owner, teammate, repoId, computerId, onComputer, inCloud } = await fixture();
    await t.run(async (ctx) => {
      await ctx.db.patch(onComputer, { status: "active" });
      await ctx.db.patch(inCloud, { status: "active", sandboxId: "cloud" });
    });
    await owner.mutation(api.computers.rename, { computerId, name: "hp" });
    expect(await owner.query(api.computers.awakeChats, {})).toEqual([
      {
        computerId,
        sessionId: onComputer,
        title: "Local",
        repoId,
        repoLabel: "eva",
        href: "/vvedantb/eva/sessions/1",
        working: false,
      },
    ]);
    expect(await teammate.query(api.computers.awakeChats, {})).toEqual([]);

    const awake = async (user: typeof owner) => {
      const { sandboxes } = await user.query(api.sandboxIdlePause.listAwakeSandboxes, {});
      return sandboxes.map(({ title, computerName }) => ({ title, computerName })).toSorted((a, b) => a.title.localeCompare(b.title));
    };
    expect(await awake(owner)).toEqual([
      { title: "Cloud", computerName: undefined },
      { title: "Local", computerName: "hp" },
    ]);
    expect(await awake(teammate)).toEqual([{ title: "Cloud", computerName: undefined }]);
  });

  test("free up space deletes the files of deleted and done chats only, and only for the owner", async () => {
    const { t, owner, teammate, ownerId, repoId, computerId, onComputer } = await fixture();
    const add = (title: string, numId: number, state: { deletedAt?: number; archive?: { archivedAt: number; sandboxDeleteAfter?: number } }) =>
      t.run((ctx) =>
        insertStandaloneSession(ctx.db, {
          repoId,
          userId: ownerId,
          createdBy: ownerId,
          status: "closed",
          title,
          numId,
          computerId,
          sandboxId: `computer_${computerId}_eva-${numId}`,
          ...state,
        }),
      );
    const deleted = await add("Deleted", 3, { deletedAt: 1, archive: { archivedAt: 1, sandboxDeleteAfter: Date.now() + 1e9 } });
    const done = await add("Finished", 4, { archive: { archivedAt: 1, sandboxDeleteAfter: Date.now() + 1e9 } });
    const reopened = await add("Opened again", 5, { archive: { archivedAt: 1 } });
    const listed = async () => await owner.query(api.computers.finishedChats, { computerId });
    expect((await listed()).map(({ title, state }) => [title, state])).toEqual([
      ["Opened again", "done"],
      ["Finished", "done"],
      ["Deleted", "deleted"],
    ]);

    await t.run(async (ctx) => {
      await ctx.db.patch(reopened, { archive: undefined });
      for (let numId = 100; numId < 300; numId++) {
        await insertStandaloneSession(ctx.db, {
          repoId,
          userId: ownerId,
          createdBy: ownerId,
          status: "closed",
          title: "Cleared long ago",
          numId,
          computerId,
          archive: { archivedAt: 1 },
        });
      }
    });
    const sessionIds = [deleted, done, reopened, onComputer];
    expect(await teammate.query(api.computers.finishedChats, { computerId })).toEqual([]);
    await expect(teammate.mutation(api.computers.freeSpace, { computerId, sessionIds })).rejects.toThrow();
    const sandbox = t.withIdentity({ subject: OWNER, issuer: SANDBOX_JWT_ISSUER });
    await expect(sandbox.mutation(api.computers.freeSpace, { computerId, sessionIds })).rejects.toThrow("sandbox");
    expect(await listed()).toHaveLength(2);

    await owner.mutation(api.computers.freeSpace, { computerId, sessionIds });
    expect(await listed()).toEqual([]);
    const left = await t.run((ctx) => Promise.all(sessionIds.map((id) => ctx.db.get(id))));
    expect(left.map((session) => session?.sandboxId)).toEqual([
      undefined,
      undefined,
      `computer_${computerId}_eva-5`,
      `computer_${computerId}_eva-1`,
    ]);
    const scheduled = await t.run((ctx) => ctx.db.system.query("_scheduled_functions").collect());
    expect(
      scheduled.filter(({ name }) => name.includes("deleteSandbox")).map(({ args }) => args[0].sandboxId).sort(),
    ).toEqual([`computer_${computerId}_eva-3`, `computer_${computerId}_eva-4`]);
  });

  test("a heartbeat reports use and version, and one from an older connector still counts", async () => {
    const { t, owner } = await fixture();
    const usage = { cpuPercent: 12, memoryUsedGb: 5.2, diskUsedGb: 38 };
    const only = async () => (await owner.query(api.computers.list, {}))[0];

    await t.mutation(api.computers.heartbeat, { token: TOKEN });
    expect((await only())?.connector).toBeUndefined();

    await t.mutation(api.computers.heartbeat, { token: TOKEN, usage, connectorVersion: "old" });
    expect(await only()).toMatchObject({ usage, connector: { version: "old", update: "waiting" } });

    const inbox = await t.query(api.computers.inbox, { token: TOKEN });
    if (inbox?.kind !== "linked") throw new Error("Not linked");
    expect(inbox.askedAgainAt).toBeNumber();
    const refused = { token: TOKEN, connectorVersion: "old", refusedVersion: inbox.version };
    await t.mutation(api.computers.heartbeat, refused);
    expect((await only())?.connector?.update).toBe("failed");
    await t.mutation(api.computers.heartbeat, { token: TOKEN, connectorVersion: inbox.version });
    expect((await only())?.connector?.update).toBe("none");
    expect(await t.query(api.computers.inbox, { token: TOKEN })).not.toHaveProperty("askedAgainAt");
  });

  test("the New dialog starts on the default computer only while that is online", async () => {
    const { t, owner, teammate, computerId } = await fixture();
    const startsOn = async (now: number) =>
      livePlace(
        null,
        await owner.query(api.computers.list, {}),
        await owner.query(api.computers.defaultChoice, {}),
        now,
      );
    await t.mutation(api.computers.heartbeat, { token: TOKEN, setup: { kind: "ready" } });
    expect(await startsOn(Date.now())).toEqual({ kind: "cloud" });
    expect(livePlace(null, await owner.query(api.computers.list, {}), undefined, Date.now())).toBeNull();

    await expect(teammate.mutation(api.computers.setDefault, { computerId })).rejects.toThrow("Computer not found");
    await owner.mutation(api.computers.setDefault, { computerId });
    expect(await startsOn(Date.now())).toEqual({ kind: "computer", computerId });
    expect(await startsOn(Date.now() + 2 * COMPUTER_OFFLINE_MS)).toEqual({ kind: "cloud" });

    await owner.mutation(api.computers.setDefault, { computerId: null });
    expect(await startsOn(Date.now())).toEqual({ kind: "cloud" });
  });

  test("chats for any computer spread by load, skip a full one, and go to the cloud when none has room", async () => {
    const { t, owner, ownerId, teammate, repoId, computerId: small } = await fixture();
    const system = { platform: "linux", vcpus: 4 };
    const online = { setup: { kind: "ready" as const }, lastSeenAt: Date.now() };
    const big = await t.run(async (ctx) => {
      await ctx.db.patch(small, { ...online, system: { ...system, memoryGb: 8 } });
      return await ctx.db.insert("computers", {
        ...online,
        userId: ownerId,
        name: "Big",
        tokenHash: "big",
        sealedToken: "",
        createdAt: 0,
        system: { ...system, memoryGb: 12 },
      });
    });
    const start = async (user: typeof owner) => {
      const { sessionId } = await user.mutation(api.chats.start, { repoId, prompt: "Hi", computerId: "any" });
      return await t.run(async (ctx) => (await ctx.db.get(sessionId))?.computerId);
    };
    const room = async (id: typeof small) => {
      const computer = (await owner.query(api.computers.list, {})).find(({ _id }) => _id === id);
      return computer && computerRoom(computer, Date.now());
    };

    const placed: Array<Awaited<ReturnType<typeof start>>> = [];
    for (let chat = 0; chat < 7; chat += 1) placed.push(await start(owner));
    expect(placed.slice(0, 2).toSorted()).toEqual([small, big].toSorted());
    expect(placed.filter((id) => id === small)).toHaveLength(2);
    expect(placed.filter((id) => id === big)).toHaveLength(4);
    expect(placed.at(-1)).toBeNull();
    expect(await room(small)).toEqual({ kind: "full", label: "Full · 2 sandboxes running" });
    expect(await start(teammate)).toBeNull();

    const picks = async (picked: RunPlace) =>
      livePlace(picked, await owner.query(api.computers.list, {}), null, Date.now())?.kind;
    expect(await picks({ kind: "anyComputer" })).toBe("cloud");
    expect(await picks({ kind: "computer", computerId: small })).toBe("cloud");
    await t.run((ctx) => ctx.db.patch(big, { system: { ...system, memoryGb: 64 } }));
    expect(await start(owner)).toBe(big);
    await t.run((ctx) => ctx.db.patch(big, { usage: { cpuPercent: 5, memoryUsedGb: 62 } }));
    expect(await start(owner)).toBeNull();

    await t.run(async (ctx) => {
      for (const chat of await ctx.db.query("sessions").collect()) await ctx.db.patch(chat._id, { status: "closed" });
      await ctx.db.patch(small, { system: { ...system, memoryGb: 32 }, usage: { cpuPercent: 5, memoryUsedGb: 16 } });
      await ctx.db.patch(big, { system: { ...system, memoryGb: 32 }, usage: { cpuPercent: 5, memoryUsedGb: 17 } });
    });
    const together = [await start(owner), await start(owner), await start(owner), await start(owner)];
    expect(together).toEqual([small, big, small, big]);

    const reported = async (sinceStart: number) => {
      await t.run(async (ctx) => {
        for (const chat of await ctx.db.query("sessions").collect()) {
          if (chat.computerId === small && chat.status === "starting") await ctx.db.patch(chat._id, { status: "active" });
          if (chat.computerId === small) await ctx.db.patch(chat._id, { createdAt: Date.now() - sinceStart });
        }
        await ctx.db.patch(small, { system: { ...system, memoryGb: 12 }, usage: { cpuPercent: 5, memoryUsedGb: 6 } });
      });
      return (await room(small))?.kind;
    };
    expect(await reported(40_000)).toBe("open");
    expect(await reported(5_000)).toBe("full");
  });

  test("an agent reaches the owner's computer and private chats when the owner asks, not when a teammate or an agent does", async () => {
    const { t, owner, teammate, teammateId, repoId, ownerId, computerId, onComputer, inCloud, chatId } =
      await fixture();
    const { ave, aveSandbox, message, question } = await t.run(async (ctx) => {
      await ctx.db.patch(computerId, { setup: { kind: "ready" }, lastSeenAt: Date.now() });
      const threadId = await ctx.db.insert("aveThreads", { userId: ownerId, updatedAt: 0 });
      const ave = await ctx.db.insert("sessions", {
        repoId,
        userId: ownerId,
        title: "Manager Ave",
        status: "active",
        numId: 9,
        aveThreadOf: threadId,
        sandboxId: "ave-1",
      });
      const message = await ctx.db.insert("messages", { parentId: chatId, role: "user", content: "Hi", timestamp: 0 });
      const question = await ctx.db.insert("pendingQuestions", {
        entityId: ave,
        toolUseId: "tool-1",
        payload: "{}",
        createdAt: 0,
      });
      return { ave, aveSandbox: "ave-1", message, question };
    });

    const worksFor = (sessionId: string, clerkUserId = OWNER, chat?: string) =>
      t.query(internal.mcp.privateChats.worksForUser, { sessionId, chatId: chat, clerkUserId });
    expect(await Promise.all([ave, onComputer, inCloud, "junk"].map((id) => worksFor(id)))).toEqual([
      true,
      true,
      false,
      false,
    ]);
    expect(await worksFor(onComputer, TEAMMATE)).toBe(false);

    const ownersAgent = t.withIdentity({ subject: OWNER, issuer: SANDBOX_JWT_ISSUER, [EVA_MCP_CLAIM]: true });
    const asksInSharedChat = async (sender: typeof owner) => {
      const { sharedSession, sharedChat } = await t.run(async (ctx) => {
        const sharedSession = await insertStandaloneSession(ctx.db, {
          repoId,
          userId: ownerId,
          createdBy: ownerId,
          title: "Shared",
          status: "active",
          sandboxId: "shared",
        });
        const sharedChat = await ctx.db.insert("sessionChats", { sessionId: sharedSession, repoId, userId: ownerId });
        return { sharedSession, sharedChat };
      });
      await sender.mutation(api.chats.send, { target: sharedChat, message: "Use my laptop", timeZone: "UTC" });
      return await worksFor(sharedSession, OWNER, sharedChat);
    };
    expect(await asksInSharedChat(owner)).toBe(true);
    expect(await asksInSharedChat(teammate)).toBe(false);
    expect(await asksInSharedChat(ownersAgent)).toBe(false);

    const fromPersonAfterEdit = async (editor: typeof owner) => {
      const id = await t.run((ctx) =>
        ctx.db.insert("queuedMessages", {
          parentId: inCloud,
          content: "Hi",
          createdAt: 0,
          userId: ownerId,
          fromPerson: true,
        }),
      );
      await editor.mutation(api.queuedMessages.update, { id, content: "Use the laptop" });
      return (await t.run((ctx) => ctx.db.get(id)))?.fromPerson;
    };
    expect(await Promise.all([owner, teammate, ownersAgent].map(fromPersonAfterEdit))).toEqual([true, false, false]);

    const seen = async (caller: { seesPrivate?: boolean }) => {
      const scope = { userId: ownerId, repoIds: [repoId], ...caller };
      const [agents, { entities }, target] = await Promise.all([
        t.query(internal.mcp.queries.listAgentSessions, { ...scope, includeIdle: true }),
        t.query(internal.mcp.queries.listEntitiesForUser, { ...scope, limit: 50 }),
        t.query(internal.mcp.queries.resolveChatTargetForUser, { userId: ownerId, id: onComputer, ...caller }),
      ]);
      return [...agents, ...entities].some(({ id }) => id === onComputer) || target !== null;
    };
    expect(await seen({ seesPrivate: true })).toBe(true);
    expect(await seen({})).toBe(false);
    const named = (id: string) => t.query(internal.mcp.privateChats.namesHiddenChat, { ids: [inCloud, id], seesPrivate: false });
    expect(await Promise.all([onComputer, chatId, message, ave, question].map(named))).toEqual(Array(5).fill(true));
    expect(await named(repoId)).toBe(false);
    const questions = async (caller: { userId: typeof ownerId; seesPrivate?: boolean }) =>
      (await t.query(internal.mcp.agentInteractionQueries.listPendingQuestionsForUser, caller)).length;
    expect(await questions({ userId: ownerId, seesPrivate: true })).toBe(1);
    expect(await questions({ userId: ownerId })).toBe(0);
    expect(await questions({ userId: teammateId, seesPrivate: true })).toBe(0);

    const calls: string[] = [];
    const tool = defineTool({
      name: "read",
      description: "",
      mutating: false,
      input: { ref: z.object({ id: z.string() }) },
      handler: async ({ ref }) => {
        calls.push(ref.id);
        return { content: [] };
      },
    });
    const [guarded] = withoutHiddenChats([tool], { runQuery: t.query }, { seesPrivate: false });
    const escaped = (id: string) => `{"ref":{"id":" ${id.replace(/^./, (first) => `\\u00${first.charCodeAt(0).toString(16)}`)} "}}`;
    expect((await guarded?.invoke(escaped(onComputer)))?.isError).toBe(true);
    await guarded?.invoke(escaped(inCloud));
    expect(calls.map((id) => id.trim())).toEqual([inCloud]);

    const find = (computer: string) =>
      t.query(internal.mcp.privateChats.findComputer, { computer, userId: ownerId, now: Date.now() });
    expect(await find("old LAPTOP")).toEqual({ ok: true, computerId });
    expect(await find("Laptop 2")).toEqual({ ok: false, error: expect.stringContaining('"Old laptop"') });
    await t.run((ctx) => ctx.db.patch(computerId, { lastSeenAt: 1 }));
    expect(await find("Old laptop")).toEqual({ ok: false, error: expect.stringContaining("Offline") });
    const program = t.withIdentity({ subject: OWNER, issuer: SANDBOX_JWT_ISSUER });
    await expect(program.mutation(api.chats.start, { repoId, prompt: "Hi", computerId })).rejects.toThrow(
      "Not available from a sandbox",
    );

    expect(await teammate.query(api.sessions.getByNumId, { repoId, numId: 9 })).toBeNull();
    expect((await owner.query(api.sessions.getByNumId, { repoId, numId: 9 }))?.title).toBe("Manager Ave");
    const reach = { repoId, sandboxId: aveSandbox };
    expect(await teammate.query(internal.sandboxHeal.canReach, reach)).toBe(false);
    expect(await owner.query(internal.sandboxHeal.canReach, reach)).toBe(true);
  });

  test("removing a computer stops its chats, so their containers lose Git and Eva access", async () => {
    const { t, owner, computerId, onComputer, inCloud } = await fixture();
    await t.run(async (ctx) => {
      await ctx.db.patch(onComputer, { status: "active" });
      await ctx.db.patch(inCloud, { status: "active" });
    });
    await owner.mutation(api.computers.remove, { computerId });
    const status = (id: typeof onComputer) => t.run(async (ctx) => (await ctx.db.get(id))?.status);
    expect(await status(onComputer)).toBe("stopping");
    expect(await status(inCloud)).toBe("active");
  });

  test("a chat sleeps when its computer goes offline, and stays awake while it answers", async () => {
    const { t, computerId, onComputer } = await fixture();
    const status = () => t.run(async (ctx) => (await ctx.db.get(onComputer))?.status);
    await t.run(async (ctx) => {
      await ctx.db.patch(onComputer, { status: "active" });
      await ctx.db.patch(computerId, { lastSeenAt: Date.now() });
    });
    await t.mutation(internal.computers.closeOfflineChats, {});
    expect(await status()).toBe("active");
    await t.run((ctx) => ctx.db.patch(computerId, { lastSeenAt: 0 }));
    await t.mutation(internal.computers.closeOfflineChats, {});
    expect(await status()).toBe("stopping");
  });

  test("the offline sweep checks expired heartbeat reports and leaves fresh ones alone", async () => {
    const { t, computerId, onComputer } = await fixture();
    const reportId = await t.run(async ({ db }) => {
      const reportId = await db.insert("computerReports", { lastSeenAt: Date.now() });
      await db.patch(computerId, { reportId, lastSeenAt: undefined });
      await db.patch(onComputer, { status: "active" });
      return reportId;
    });
    const sweep = async () => {
      await t.mutation(internal.computers.closeOfflineChats, {});
      return t.run(async ({ db }) => (await db.get(onComputer))?.status);
    };
    expect(await sweep()).toBe("active");
    await t.run(({ db }) => db.patch(reportId, { lastSeenAt: Date.now() - COMPUTER_OFFLINE_MS - 1 }));
    expect(await sweep()).toBe("stopping");
  });

  test("a message to a computer that is away waits, and runs when the computer is back", async () => {
    const { t, ownerId, repoId, computerId, onComputer, chatId } = await fixture();
    const status = () => t.run(async (ctx) => (await ctx.db.get(onComputer))?.status);
    const seen = (lastSeenAt: number) => t.run((ctx) => ctx.db.patch(computerId, { lastSeenAt }));
    const fail = async () => {
      await t.run((ctx) => ctx.db.patch(onComputer, { status: "starting" }));
      await t.mutation(internal._sessions.sandbox.sandboxError, {
        sessionId: onComputer,
        error: computerOfflineMessage("Old laptop"),
      });
    };
    const secondTab = await t.run(async (ctx) => {
      await ctx.db.patch(onComputer, { status: "active" });
      await ctx.db.patch(computerId, { lastSeenAt: 0, setup: { kind: "ready" } });
      return await ctx.db.insert("sessionChats", { sessionId: onComputer, repoId, userId: ownerId });
    });
    const waiting = await t.run((ctx) =>
      ctx.db.insert("queuedMessages", { parentId: secondTab, userId: ownerId, content: "Hi", order: 1, createdAt: 1 }),
    );

    const afterTurn = internal._queues.helpers.drainQueueAfterBackgroundAgents;
    const forSession = { parentId: onComputer };
    const otherTurn = await t.run((ctx) =>
      ctx.db.insert("turns", {
        entityId: chatId,
        sessionId: onComputer,
        streamingEntityId: String(chatId),
        state: "running",
        open: true,
        turnStartedAt: Date.now(),
        leaseExpiresAt: Date.now() + 60_000,
        leaseGeneration: 1,
        model: "claude:sonnet",
        repoId,
      }),
    );
    await t.mutation(afterTurn, { parentId: secondTab });
    expect(await status()).toBe("active");
    const laterLooks = await t.run((ctx) => ctx.db.system.query("_scheduled_functions").collect());
    expect(laterLooks.map(({ name, args }) => [name, args[0]])).toEqual([
      ["_queues/helpers:drainQueueQuietly", { parentId: secondTab }],
    ]);
    await t.run((ctx) => ctx.db.delete(otherTurn));

    await t.mutation(afterTurn, { parentId: secondTab });
    expect(await status()).toBe("stopping");
    await t.run((ctx) => ctx.db.patch(onComputer, { status: "closed" }));
    await t.mutation(internal._queues.helpers.drainQueueQuietly, forSession);
    expect(await status()).toBe("starting");
    expect(await t.run((ctx) => ctx.db.get(waiting))).not.toBeNull();

    await fail();
    expect(await status()).toBe("closed");
    expect(await t.run((ctx) => ctx.db.query("messages").withIndex("by_parent", (q) => q.eq("parentId", chatId)).collect())).toEqual([]);
    await t.mutation(internal.computers.startAfterBreak, { sessionId: onComputer });
    expect(await status()).toBe("closed");
    await t.mutation(api.computers.heartbeat, { token: TOKEN, setup: { kind: "ready" } });
    expect(await status()).toBe("starting");

    await fail();
    await seen(Date.now());
    await t.mutation(internal.computers.startAfterBreak, { sessionId: onComputer });
    expect(await status()).toBe("starting");

    await t.run(async (ctx) => {
      await ctx.db.patch(onComputer, { status: "active" });
      await ctx.db.patch(waiting, { model: "claude:opus" });
    });
    await t.mutation(internal._queues.helpers.drainQueueQuietly, forSession);
    expect(await t.run((ctx) => ctx.db.get(waiting))).toBeNull();
  });

  test("removing a computer ends its access, drops its waiting commands and tells it to clean up", async () => {
    const { t, owner, computerId } = await fixture();
    await t.mutation(internal.computers.enqueue, { computerId, request: new ArrayBuffer(1) });
    const before = await t.query(api.computers.inbox, { token: TOKEN });
    expect(before).toMatchObject({ kind: "linked", commands: [{}] });
    expect(await t.query(api.computers.inbox, { token: "b".repeat(64) })).toBeNull();
    await owner.mutation(api.computers.remove, { computerId });
    expect(await t.query(api.computers.inbox, { token: TOKEN })).toEqual({ kind: "removed", computerId });
    expect(await t.run((ctx) => ctx.db.query("computerCommands").collect())).toEqual([]);
  });

  test("the set-up command reports its steps, names the computer once, and stops working after a removal", async () => {
    const { t, owner, computerId } = await fixture();
    process.env.CONVEX_CLOUD_URL ??= "https://eva.convex.cloud";
    process.env.CONVEX_SITE_URL ??= "https://eva.convex.site";
    await t.run((ctx) => ctx.db.patch(computerId, { name: NEW_COMPUTER_NAME }));
    const headers = { Authorization: `Bearer ${TOKEN}` };
    const report = (body: { name: string; step: string; problem: string }) =>
      t.fetch("/computer/progress", { method: "POST", headers, body: JSON.stringify(body) });
    const computer = async () => (await owner.query(api.computers.list, {}))[0];

    expect((await report({ name: "OLD-LAPTOP", step: "docker", problem: "" })).status).toBe(204);
    expect(await computer()).toMatchObject({
      name: "OLD-LAPTOP",
      setup: { kind: "installing", step: "docker" },
    });
    await owner.mutation(api.computers.rename, { computerId, name: "Shelf" });
    await report({ name: "OLD-LAPTOP", step: "docker", problem: "No network" });
    expect(await computer()).toMatchObject({
      name: "Shelf",
      setup: { kind: "failed", error: "No network" },
    });
    expect((await report({ name: "x", step: "format-disk", problem: "" })).status).toBe(400);

    const script = async () => await (await t.fetch("/computer/setup/windows", { headers })).text();
    expect(await script()).toContain(TOKEN);
    expect(await script()).not.toMatch(/__[A-Z_]+__/);
    await owner.mutation(api.computers.remove, { computerId });
    expect(await script()).not.toContain(TOKEN);
    expect(await script()).toContain("expired");
    const cleanUp = await t.fetch("/computer/setup/keep-running", { headers });
    expect(await cleanUp.text()).toContain("--unregister Eva");
  });

  test("a computer whose set-up nobody ran disappears after a day, and a used one stays", async () => {
    const { t, owner, ownerId } = await fixture();
    const add = (name: string, createdAt: number, lastSeenAt?: number) =>
      t.run((ctx) =>
        ctx.db.insert("computers", {
          userId: ownerId,
          name,
          tokenHash: name,
          sealedToken: "sealed",
          createdAt,
          lastSeenAt,
        }),
      );
    await add("Just added", Date.now());
    await add("Used", 0, 1);
    await t.mutation(internal.computers.expireCommands, {});
    const names = (await owner.query(api.computers.list, {})).map(({ name }) => name);
    expect(names.sort()).toEqual(["Just added", "Used"]);
    expect(await t.query(api.computers.inbox, { token: TOKEN })).toMatchObject({ kind: "removed" });
  });
});
