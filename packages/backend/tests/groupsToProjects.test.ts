import { convexTest } from "convex-test";
import { afterEach, beforeEach, describe, expect, test, vi } from "bun:test";
import schema from "../convex/schema";
import { convertSessionGroup } from "../convex/_sessions/groupIntoProject";
import { modules } from "./_helpers/convexModules";

const TIMEOUT_MS = 30_000;
const PR_URL = "https://github.com/vvedantb/docs/pull/9";

async function fixture() {
  const t = convexTest(schema, modules);
  const ids = await t.run(async (ctx) => {
    const userId = await ctx.db.insert("users", { clerkId: "clerk|groups" });
    const insertRepo = (name: string) =>
      ctx.db.insert("githubRepos", {
        owner: "vvedantb",
        name,
        installationId: 1,
        connectedBy: userId,
      });
    const webRepoId = await insertRepo("eva");
    const docsRepoId = await insertRepo("docs");
    const groupId = await ctx.db.insert("sessionGroups", {
      createdBy: userId,
      name: "Checkout",
    });
    const insertSession = (
      repoId: typeof webRepoId,
      title: string,
      numId: number,
      archived: boolean,
    ) =>
      ctx.db.insert("sessions", {
        owner: { kind: "standalone" },
        repoId,
        userId,
        createdBy: userId,
        title,
        status: "closed",
        numId,
        sessionGroupId: groupId,
        ...(archived ? { archive: { archivedAt: 0 } } : {}),
      });
    const webId = await insertSession(webRepoId, "Checkout page", 1, false);
    const docsId = await insertSession(docsRepoId, "Checkout docs", 1, false);
    const archivedId = await insertSession(webRepoId, "Old try", 2, true);
    await ctx.db.insert("pullRequests", {
      repoId: docsRepoId,
      prUrl: PR_URL,
      prNumber: 9,
      headBranch: "docs-branch",
      state: "open",
      primary: true,
      origin: "eva",
      owner: { kind: "session", sessionId: docsId },
      createdAt: 0,
      updatedAt: 0,
    });
    return { webRepoId, docsRepoId, groupId, webId, docsId, archivedId };
  });
  return { t, ...ids };
}

describe("groupsToProjects", () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  test(
    "a two-repo group becomes a project whose tasks keep their repos and PRs",
    async () => {
      const f = await fixture();
      const result = await f.t.run(async (ctx) => {
        const group = await ctx.db.get(f.groupId);
        if (!group) throw new Error("group missing");
        return await convertSessionGroup(ctx, group);
      });
      expect(result.moved).toBe(2);

      const state = await f.t.run(async (ctx) => {
        const projectId = result.projectId;
        if (!projectId) throw new Error("no project");
        const project = await ctx.db.get(projectId);
        const tasks = await ctx.db
          .query("agentTasks")
          .withIndex("by_project", (q) => q.eq("projectId", projectId))
          .collect();
        const pr = await ctx.db
          .query("pullRequests")
          .filter((q) => q.eq(q.field("prUrl"), PR_URL))
          .first();
        return {
          project,
          tasks,
          pr,
          group: await ctx.db.get(f.groupId),
          web: await ctx.db.get(f.webId),
          docs: await ctx.db.get(f.docsId),
          archived: await ctx.db.get(f.archivedId),
        };
      });

      expect(state.project?.repoId).toBe(f.webRepoId);
      expect(state.project?.title).toBe("Checkout");
      expect(state.tasks.map((task) => task.repoId).sort()).toEqual(
        [f.webRepoId, f.docsRepoId].sort(),
      );
      const docsTask = state.tasks.find((task) => task.repoId === f.docsRepoId);
      expect(state.docs?.owner).toEqual({ kind: "task", taskId: docsTask?._id });
      expect(state.pr?.owner).toEqual({ kind: "task", taskId: docsTask?._id });
      expect(state.web?.owner.kind).toBe("task");
      expect(state.archived?.owner).toEqual({ kind: "standalone" });
      expect(state.archived?.sessionGroupId).toBeUndefined();
      expect(state.web?.sessionGroupId).toBeUndefined();
      expect(state.group).toBeNull();
    },
    TIMEOUT_MS,
  );
});
