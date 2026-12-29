import { convexTest } from "convex-test";
import { describe, expect, test } from "bun:test";
import { api, internal } from "../convex/_generated/api";
import { repoTaskTags } from "../convex/_agentTasks/boardTags";
import schema from "../convex/schema";
import { insertWorkSession } from "../convex/_sessions/work";
import { modules } from "./_helpers/convexModules";

const TIMEOUT_MS = 30_000;
const CLERK_ID = "clerk|quick-task-tags";

async function fixture() {
  const t = convexTest(schema, modules);
  const ids = await t.run(async (ctx) => {
    const userId = await ctx.db.insert("users", { clerkId: CLERK_ID });
    const repoId = await ctx.db.insert("githubRepos", {
      owner: "vvedantb",
      name: "quick-task-tags-test",
      installationId: 1,
      connectedBy: userId,
    });
    const repo = await ctx.db.get(repoId);
    if (!repo) throw new Error("repo not stored");
    const projectId = await ctx.db.insert("projects", {
      repoId,
      userId,
      title: "Tags project",
      rawInput: "tags",
      numId: 1,
      updatedAt: Date.now(),
    });
    const work = async (
      title: string,
      extra: { tags?: string[]; projectId?: typeof projectId },
    ) =>
      (await insertWorkSession(ctx, { repo, createdBy: userId, title, workStatus: "todo", ...extra }))._id;
    const taskId = await work("Fix login", { tags: ["ui", "bug"] });
    await work("Tidy styles", { tags: ["ui"] });
    await work("No tags", {});
    const deletedId = await work("Deleted session", { tags: ["deleted"] });
    await ctx.db.patch(deletedId, { deletedAt: Date.now() });
    await work("Project task", { projectId, tags: ["project"] });
    return { repoId, taskId, userId };
  });
  return { ...ids, t, asUser: t.withIdentity({ subject: CLERK_ID }) };
}

describe("sessions.listTags", () => {
  test("column totals track sharing, status, deletion and filters after backfill", async () => {
    const { t, asUser, repoId, taskId: id } = await fixture();
    const count = async (column: "todo" | "done", tags: string[] = []) =>
      (await asUser.query(api.sessions.countBoard, {
        repoIds: [repoId], column, q: "", user: "all", tags, timeRange: "all",
        sortField: "updated", sortDir: "desc", now: Date.now(),
      })).count;
    expect(await count("todo")).toBe(3);
    await t.mutation(internal.migrations.backfillRepoTaskTags, {});
    await t.mutation(internal.migrations.backfillRepoTaskTags, {});
    expect((await t.run(ctx => ctx.db.query("repoBoardCounts").unique()))?.todo).toBe(3);
    expect(await count("todo", ["bug"])).toBe(1);
    await asUser.mutation(api.sessions.setOnBoard, { id, onBoard: false });
    expect(await count("todo")).toBe(2);
    await asUser.mutation(api.sessions.updateStatus, { id, status: "done" });
    expect(await count("done")).toBe(1);
    await asUser.mutation(api.sessions.deleteWork, { id });
    expect(await count("done")).toBe(0);
    await asUser.mutation(api.sessions.restoreWork, { id });
    expect(await count("done")).toBe(1);
  }, TIMEOUT_MS);

  test("maintains shared tags through edits, generation, deletion, restore and repo moves", async () => {
    const { t, asUser, repoId, userId, taskId: id } = await fixture();
    const tags = (repo = repoId) => asUser.query(api.sessions.listTags, { repoId: repo });
    await t.mutation(internal.migrations.backfillRepoTaskTags, {});
    expect((await t.run(ctx => repoTaskTags(ctx.db, repoId)))?.counts).toHaveLength(2);
    expect(await tags()).toEqual(["bug", "ui"]);
    await asUser.mutation(api.sessions.updateWork, { id, tags: ["ux", "ux"] });
    expect(await tags()).toEqual(["ui", "ux"]);
    await t.mutation(internal._agentTasks.internal.applyGeneratedTags, { sessionId: id, tags: ["backend"] });
    expect(await tags()).toEqual(["backend", "ui", "ux"]);
    await asUser.mutation(api.sessions.deleteWork, { id });
    expect(await tags()).toEqual(["ui"]);
    await asUser.mutation(api.sessions.restoreWork, { id });
    expect(await tags()).toEqual(["backend", "ui", "ux"]);
    const other = await t.run(async ({ db }) => {
      const repoId = await db.insert("githubRepos", { owner: "test", name: "other", installationId: 1, connectedBy: userId });
      await db.insert("repoTaskTags", { repoId, counts: [] });
      return repoId;
    });
    await asUser.mutation(api.sessions.updateWork, { id, repoId: other, tags: ["moved"] });
    expect(await tags()).toEqual(["ui"]);
    expect(await tags(other)).toEqual(["moved"]);
  }, TIMEOUT_MS);

  test(
    "lists each tag of the live work outside projects once, sorted",
    async () => {
      const f = await fixture();
      expect(await f.asUser.query(api.sessions.listTags, { repoId: f.repoId })).toEqual(["bug", "ui"]);
    },
    TIMEOUT_MS,
  );

  test(
    "shows nothing to a user without access to the repo",
    async () => {
      const f = await fixture();
      await f.t.run((ctx) => ctx.db.insert("users", { clerkId: "clerk|outsider" }));
      const outsider = f.t.withIdentity({ subject: "clerk|outsider" });
      expect(await outsider.query(api.sessions.listTags, { repoId: f.repoId })).toEqual([]);
    },
    TIMEOUT_MS,
  );
});
