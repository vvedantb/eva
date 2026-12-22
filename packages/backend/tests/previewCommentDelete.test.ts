import { convexTest } from "convex-test";
import workflow from "@convex-dev/workflow/test";
import { afterEach, beforeEach, describe, expect, test, vi } from "bun:test";
import { api } from "../convex/_generated/api";
import type { Id } from "../convex/_generated/dataModel";
import schema from "../convex/schema";
import { modules } from "./_helpers/convexModules";

const AUTHOR = "clerk|comment-author";
const TEAMMATE = "clerk|comment-teammate";
const annotation = { element: "div", pagePath: "/home" };

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["setTimeout"] });
});
afterEach(() => {
  vi.useRealTimers();
});

async function fixture() {
  const t = convexTest(schema, modules);
  workflow.register(t);
  const ids = await t.run(async (ctx) => {
    const authorId = await ctx.db.insert("users", { clerkId: AUTHOR });
    const teammateId = await ctx.db.insert("users", { clerkId: TEAMMATE });
    const teamId = await ctx.db.insert("teams", { name: "Eva", createdBy: authorId, createdAt: 0 });
    for (const userId of [authorId, teammateId]) {
      await ctx.db.insert("teamMembers", { teamId, userId, role: "member", joinedAt: 0 });
    }
    const repoId = await ctx.db.insert("githubRepos", {
      owner: "vvedantb",
      name: "eva",
      installationId: 1,
      connectedBy: authorId,
      teamId,
    });
    const sessionId = await ctx.db.insert("sessions", {
      workStatus: "in_progress",
      repoId,
      userId: authorId,
      createdBy: authorId,
      title: "Login fix",
      status: "active",
      sandboxId: "sbx-delete",
    });
    const chatId = await ctx.db.insert("sessionChats", { sessionId, repoId, userId: authorId });
    return { authorId, teammateId, chatId };
  });
  return {
    t,
    author: t.withIdentity({ subject: AUTHOR }),
    teammate: t.withIdentity({ subject: TEAMMATE }),
    ...ids,
  };
}

type Fixture = Awaited<ReturnType<typeof fixture>>;

const note = (f: Fixture, file?: Id<"_storage">) =>
  f.t.run(async (ctx) => {
    const id = await ctx.db.insert("messages", {
      parentId: f.chatId,
      role: "user",
      content: "Move this up",
      timestamp: 1_000,
      userId: f.authorId,
      quiet: true,
      annotation,
      attachmentStorageIds: file && [file],
    });
    for (const message of ["Move this up", "Something else"]) {
      await ctx.db.insert("notifications", {
        userId: f.teammateId,
        type: "mention",
        title: "Mentioned",
        message,
        read: false,
        createdAt: 1_000,
      });
    }
    return { id };
  });

const queue = (f: Fixture, extra: { shownAsSent?: boolean; steer?: "requested" } = {}) =>
  f.t.run((ctx) =>
    ctx.db.insert("queuedMessages", {
      parentId: f.chatId,
      content: "Make it blue",
      createdAt: 2_000,
      order: 2_000,
      userId: f.authorId,
      annotation,
      ...extra,
    }),
  );

const evaTurn = (f: Fixture) =>
  f.t.run((ctx) =>
    ctx.db.insert("messages", { parentId: f.chatId, role: "assistant", content: "", timestamp: 3_000 }),
  );

const exists = (f: Fixture, id: Id<"messages"> | Id<"queuedMessages">) =>
  f.t.run(async (ctx) => (await ctx.db.get(id)) !== null);

const deletable = async (f: Fixture, caller: Fixture["author"] = f.author) =>
  (await caller.query(api.previewComments.list, { chatId: f.chatId })).map((c) => c.canDelete);

describe("taking back a preview comment", () => {
  test("an unread note goes with its file and only its own mention", async () => {
    const f = await fixture();
    const file = await f.t.run((ctx) => ctx.storage.store(new Blob(["shot"])));
    const { id } = await note(f, file);
    expect(await f.author.mutation(api.previewComments.remove, { id })).toBe("deleted");
    const left = await f.t.run(async (ctx) => ({
      file: await ctx.storage.getUrl(file),
      mentions: (await ctx.db.query("notifications").collect()).map((row) => row.message),
    }));
    expect(await exists(f, id)).toBe(false);
    expect(left).toEqual({ file: null, mentions: ["Something else"] });
  });

  test("a note Eva's turn has read stays", async () => {
    const f = await fixture();
    const { id } = await note(f);
    expect(await deletable(f)).toEqual([true]);
    await evaTurn(f);
    expect(await deletable(f)).toEqual([false]);
    expect(await f.author.mutation(api.previewComments.remove, { id })).toBe("received");
    expect(await exists(f, id)).toBe(true);
  });

  test("a note with a reply stays", async () => {
    const f = await fixture();
    const { id } = await note(f);
    await f.teammate.mutation(api.threads.reply, { rootId: id, content: "Agreed" });
    expect(await f.author.mutation(api.previewComments.remove, { id })).toBe("replied");
    expect(await exists(f, id)).toBe(true);
  });

  test("a queued comment goes, and once Eva took it the caller hears so", async () => {
    const f = await fixture();
    const id = await queue(f);
    expect(await deletable(f)).toEqual([true]);
    expect(await f.author.mutation(api.previewComments.remove, { id })).toBe("deleted");
    expect(await exists(f, id)).toBe(false);
    expect(await f.author.mutation(api.previewComments.remove, { id })).toBe("received");
  });

  test("a queued comment that is steering into the turn stays", async () => {
    const f = await fixture();
    const id = await queue(f, { steer: "requested" });
    expect(await f.author.mutation(api.previewComments.remove, { id })).toBe("received");
    expect(await exists(f, id)).toBe(true);
  });

  test("a queue row that already shows as a sent message is not listed twice", async () => {
    const f = await fixture();
    await queue(f, { shownAsSent: true });
    expect(await deletable(f)).toEqual([]);
  });

  test("a teammate cannot delete someone else's comment", async () => {
    const f = await fixture();
    const { id } = await note(f);
    expect(await deletable(f, f.teammate)).toEqual([false]);
    await expect(f.teammate.mutation(api.previewComments.remove, { id })).rejects.toThrow("Comment not found");
    expect(await exists(f, id)).toBe(true);
  });
});
