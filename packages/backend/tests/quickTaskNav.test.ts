import { convexTest } from "convex-test";
import { describe, expect, test } from "bun:test";
import { api } from "../convex/_generated/api";
import schema from "../convex/schema";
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
    const now = Date.now();
    const projectId = await ctx.db.insert("projects", {
      repoId,
      userId,
      title: "Nav project",
      rawInput: "nav",
      numId: 1,
      updatedAt: now,
    });
    const task = (title: string, extra: { description?: string; archivedAt?: number; projectId?: typeof projectId }) =>
      ctx.db.insert("agentTasks", {
        title,
        status: "todo",
        repoId,
        createdAt: now,
        updatedAt: now,
        createdBy: userId,
        ...extra,
      });
    const describedId = await task("Fix login", { description: "The banana button breaks" });
    const plainId = await task("Tidy styles", {});
    await task("Archived task", { archivedAt: now });
    await task("Project task", { projectId });
    return { repoId, describedId, plainId };
  });
  return { ...ids, asUser: t.withIdentity({ subject: CLERK_ID }) };
}

describe("agentTasks.listQuickTaskNav", () => {
  test(
    "lists live quick tasks as lean rows and resolves the search on the server",
    async () => {
      const f = await fixture();
      const rows = await f.asUser.query(api.agentTasks.listQuickTaskNav, {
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
