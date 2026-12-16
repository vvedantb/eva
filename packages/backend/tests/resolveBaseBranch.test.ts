import { expect, test } from "bun:test";
import { FALLBACK_GIT_BASE_BRANCH } from "@eva/shared";
import {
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

test("a project child task targets the project branch, not main", () => {
  const projectId = "p1" as Id<"projects">;
  const repo = { defaultBaseBranch: "main" };
  const task = { baseBranch: "main" };
  expect(
    resolveTaskWorkflowBaseBranch(
      task,
      { _id: projectId, usesProjectBranch: true },
      repo,
    ),
  ).toBe("eva/project-p1");
  expect(
    resolveTaskWorkflowBaseBranch(
      task,
      { _id: projectId, usesProjectBranch: undefined },
      repo,
    ),
  ).toBe("main");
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
