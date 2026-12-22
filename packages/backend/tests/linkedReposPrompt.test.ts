import { expect, test } from "bun:test";
import { buildLinkedReposSection } from "../convex/prompts/shared";

test("buildLinkedReposSection returns nothing for a single-repo session", () => {
  expect(
    buildLinkedReposSection(
      { owner: "evalucom", name: "carepulse-web", branchName: "eva/session-1" },
      [],
    ),
  ).toBe("");
});

test("buildLinkedReposSection describes the primary and every linked repo", () => {
  const section = buildLinkedReposSection(
    { owner: "evalucom", name: "carepulse-web", branchName: "eva/session-1" },
    [
      {
        owner: "evalucom",
        name: "carepulse-api",
        path: "/tmp/workspace/carepulse-api",
        branchName: "eva/session-1",
        baseBranch: "main",
      },
      {
        owner: "evalucom",
        name: "carepulse-worker",
        path: "/tmp/workspace/carepulse-worker",
        branchName: "eva/session-1",
        baseBranch: "develop",
      },
    ],
  );

  expect(section).toBe(`

## Linked repositories
This session spans several repos. All are checked out under /tmp/workspace:
- evalucom/carepulse-web   /tmp/workspace/carepulse-web   (primary, your cwd)   branch eva/session-1
- evalucom/carepulse-api   /tmp/workspace/carepulse-api   branch eva/session-1   base main
- evalucom/carepulse-worker   /tmp/workspace/carepulse-worker   branch eva/session-1   base develop
Before running a linked repo's commands, load its env: cd <path> && set -a && . ./.env.eva && set +a (the file is absent when the repo has no Eva env vars).
Eva commits and pushes every repo you changed after the turn, and opens one PR per repo.
Keep plan.md, screenshots/ and recordings/ in /tmp/repo.`);
});
