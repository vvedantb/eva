import { convexTest } from "convex-test";
import { describe, expect, test } from "bun:test";
import { api } from "../convex/_generated/api";
import schema from "../convex/schema";
import { insertWorkSession } from "../convex/_sessions/work";
import { modules } from "./_helpers/convexModules";

const TIMEOUT_MS = 30_000;
const CLERK_ID = "clerk|quick-task-nav";

async function fixture() {
  const t = convexTest(schema, modules);
  const ids = await t.run(async (ctx) => {
    const userId = await ctx.db.insert("users", { clerkId: CLERK_ID });
    const repoId = await ctx.db.insert("githubRepos", {
      owner: "vvedantb",
      name: "quick-task-nav-test",
      installationId: 1,
      connectedBy: userId,
    });
    const repo = await ctx.db.get(repoId);
    if (!repo) throw new Error("repo not stored");
    const projectId = await ctx.db.insert("projects", {
      repoId,
      userId,
      title: "Nav project",
      rawInput: "nav",
      numId: 1,
      updatedAt: Date.now(),
    });
    const work = async (
      title: string,
      extra: { description?: string; projectId?: typeof projectId },
    ) =>
      (await insertWorkSession(ctx, { repo, createdBy: userId, title, workStatus: "todo", ...extra }))._id;
    const describedId = await work("Fix login", { description: "The banana button breaks" });
    const plainId = await work("Tidy styles", {});
    const deletedId = await work("Deleted session", {});
    await ctx.db.patch(deletedId, { deletedAt: Date.now() });
    await work("Project task", { projectId });
    return { repoId, describedId, plainId };
  });
  return { ...ids, asUser: t.withIdentity({ subject: CLERK_ID }) };
}

describe("sessions.listBoardNav", () => {
  test(
    "lists live work outside projects as lean rows and resolves the search on the server",
    async () => {
      const f = await fixture();
      const rows = await f.asUser.query(api.sessions.listBoardNav, {
        repoId: f.repoId,
        q: "BANANA",
        withLastRun: false,
      });
      expect(rows.map((row) => row._id).sort()).toEqual([f.describedId, f.plainId].sort());
      expect(rows.every((row) => !("description" in row))).toBe(true);
      const matches = Object.fromEntries(rows.map((row) => [row._id, row.matchesSearch]));
      expect(matches[f.describedId]).toBe(true);
      expect(matches[f.plainId]).toBe(false);
    },
    TIMEOUT_MS,
  );
});
