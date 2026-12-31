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

  expect(section.split("\n").filter((line) => line.startsWith("- "))).toEqual([
    "- evalucom/carepulse-web   /tmp/workspace/carepulse-web   (primary, your cwd)   branch eva/session-1",
    "- evalucom/carepulse-api   /tmp/workspace/carepulse-api   branch eva/session-1   base main",
    "- evalucom/carepulse-worker   /tmp/workspace/carepulse-worker   branch eva/session-1   base develop",
  ]);
});
