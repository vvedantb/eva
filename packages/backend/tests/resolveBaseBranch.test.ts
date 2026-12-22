import { expect, test } from "bun:test";
import { FALLBACK_GIT_BASE_BRANCH } from "@eva/shared";
import { convexTest } from "convex-test";
import schema from "../convex/schema";
import { modules } from "./_helpers/convexModules";
import {
  loadTaskBaseBranch,
  resolveNewTaskBaseBranch,
  resolveProjectBaseBranch,
  resolveTaskWorkflowBaseBranch,
} from "../convex/_agentTasks/resolveBaseBranch";
import { resolveSessionBaseBranch } from "../convex/_sessions/baseBranch";
import type { Id } from "../convex/_generated/dataModel";

async function someRepoId(): Promise<Id<"githubRepos">> {
  const t = convexTest(schema, modules);
  return await t.run(async (ctx) => {
    const userId = await ctx.db.insert("users", { clerkId: "user_base_plain" });
    return await ctx.db.insert("githubRepos", {
      owner: "vvedantb",
      name: "eva",
      installationId: 1,
      connectedBy: userId,
    });
  });
}

test("resolveTaskWorkflowBaseBranch uses the task's base, then the repo default", async () => {
  const repoId = await someRepoId();
  expect(
    resolveTaskWorkflowBaseBranch(
      { baseBranch: "feature/x", repoId },
      null,
      { defaultBaseBranch: "main" },
    ),
  ).toBe("feature/x");

  expect(
    resolveTaskWorkflowBaseBranch(
      { baseBranch: "  ", repoId },
      null,
      { defaultBaseBranch: "develop" },
    ),
  ).toBe("develop");
});

test("resolveTaskWorkflowBaseBranch falls back when all candidates empty", async () => {
  const repoId = await someRepoId();
  expect(
    resolveTaskWorkflowBaseBranch({ baseBranch: undefined, repoId }, null, null),
  ).toBe(FALLBACK_GIT_BASE_BRANCH);
});

test("a project child task targets the project branch, not main", async () => {
  const t = convexTest(schema, modules);
  await t.run(async (ctx) => {
    const userId = await ctx.db.insert("users", { clerkId: "user_base" });
    const repoId = await ctx.db.insert("githubRepos", {
      owner: "vvedantb",
      name: "eva",
      installationId: 1,
      connectedBy: userId,
      defaultBaseBranch: "main",
    });
    const project = (usesProjectBranch: boolean | undefined) =>
      ctx.db.insert("projects", {
        repoId,
        userId,
        title: "Project",
        rawInput: "Project",
        numId: 1,
        usesProjectBranch,
      });
    const childOf = (projectId: Id<"projects">) => ({
      repoId,
      projectId,
      baseBranch: "main",
    });
    const branchProject = await project(true);
    const olderProject = await project(undefined);
    expect(await loadTaskBaseBranch(ctx.db, childOf(branchProject))).toBe(
      `eva/project-${branchProject}`,
    );
    expect(await loadTaskBaseBranch(ctx.db, childOf(olderProject))).toBe(
      "main",
    );
  });
});

test("a task in another repo than the project's home repo ignores the project branch", async () => {
  const t = convexTest(schema, modules);
  await t.run(async (ctx) => {
    const userId = await ctx.db.insert("users", { clerkId: "user_cross" });
    const repo = (name: string) =>
      ctx.db.insert("githubRepos", {
        owner: "vvedantb",
        name,
        installationId: 1,
        connectedBy: userId,
        defaultBaseBranch: "develop",
      });
    const homeRepoId = await repo("home");
    const otherRepoId = await repo("other");
    const projectId = await ctx.db.insert("projects", {
      repoId: homeRepoId,
      userId,
      title: "Project",
      rawInput: "Project",
      numId: 1,
      usesProjectBranch: true,
    });
    const home = { repoId: homeRepoId, projectId, baseBranch: undefined };
    const other = { repoId: otherRepoId, projectId, baseBranch: undefined };
    expect(await loadTaskBaseBranch(ctx.db, home)).toBe(
      `eva/project-${projectId}`,
    );
    expect(await loadTaskBaseBranch(ctx.db, other)).toBe("develop");
    expect(
      await loadTaskBaseBranch(ctx.db, { ...other, baseBranch: "release" }),
    ).toBe("release");
  });
});

test("resolveNewTaskBaseBranch prefers the explicit pick, then the repo", () => {
  expect(
    resolveNewTaskBaseBranch("explicit", { defaultBaseBranch: "main" }),
  ).toBe("explicit");
  expect(
    resolveNewTaskBaseBranch(undefined, { defaultBaseBranch: "main" }),
  ).toBe("main");
});

test("resolveSessionBaseBranch prefers the branch chosen at session creation", () => {
  expect(
    resolveSessionBaseBranch(
      { baseBranch: "main" },
      { defaultBaseBranch: "staging" },
    ),
  ).toBe("main");
});

test("resolveSessionBaseBranch falls back to repo default then constant", () => {
  expect(
    resolveSessionBaseBranch(
      { baseBranch: undefined },
      { defaultBaseBranch: "staging" },
    ),
  ).toBe("staging");
  expect(resolveSessionBaseBranch({ baseBranch: "  " }, null)).toBe(
    FALLBACK_GIT_BASE_BRANCH,
  );
});

test("resolveProjectBaseBranch treats a blank project base as missing", () => {
  expect(
    resolveProjectBaseBranch(
      { baseBranch: "release/x" },
      { defaultBaseBranch: "main" },
    ),
  ).toBe("release/x");
  expect(
    resolveProjectBaseBranch({ baseBranch: "  " }, { defaultBaseBranch: "main" }),
  ).toBe("main");
  expect(resolveProjectBaseBranch({ baseBranch: "" }, null)).toBe(
    FALLBACK_GIT_BASE_BRANCH,
  );
});
