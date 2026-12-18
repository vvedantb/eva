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

test("resolveTaskWorkflowBaseBranch uses the task's base, then the repo default", () => {
  expect(
    resolveTaskWorkflowBaseBranch(
      { baseBranch: "feature/x" },
      null,
      { defaultBaseBranch: "main" },
    ),
  ).toBe("feature/x");

  expect(
    resolveTaskWorkflowBaseBranch(
      { baseBranch: "  " },
      null,
      { defaultBaseBranch: "develop" },
    ),
  ).toBe("develop");
});

test("resolveTaskWorkflowBaseBranch falls back when all candidates empty", () => {
  expect(
    resolveTaskWorkflowBaseBranch({ baseBranch: undefined }, null, null),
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

test("a task in another repo than the project's home repo ignores the project branch", () => {
  const project = {
    _id: "p1" as Id<"projects">,
    repoId: "homeRepo" as Id<"githubRepos">,
    usesProjectBranch: true,
  };
  const task = (repoId: string) => ({
    repoId: repoId as Id<"githubRepos">,
    baseBranch: undefined,
  });
  const repo = { defaultBaseBranch: "develop" };
  expect(resolveTaskWorkflowBaseBranch(task("homeRepo"), project, repo)).toBe(
    "eva/project-p1",
  );
  expect(resolveTaskWorkflowBaseBranch(task("otherRepo"), project, repo)).toBe(
    "develop",
  );
  expect(
    resolveTaskWorkflowBaseBranch(
      { repoId: "otherRepo" as Id<"githubRepos">, baseBranch: "release" },
      project,
      repo,
    ),
  ).toBe("release");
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
