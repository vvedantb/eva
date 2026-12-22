import { convexTest } from "convex-test";
import { describe, expect, test } from "bun:test";
import { api } from "../convex/_generated/api";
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
    await work("Fix login", { tags: ["ui", "bug"] });
    await work("Tidy styles", { tags: ["ui"] });
    await work("No tags", {});
    const deletedId = await work("Deleted session", { tags: ["deleted"] });
    await ctx.db.patch(deletedId, { deletedAt: Date.now() });
    await work("Project task", { projectId, tags: ["project"] });
    return { repoId };
  });
  return { ...ids, t, asUser: t.withIdentity({ subject: CLERK_ID }) };
}

describe("sessions.listTags", () => {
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
