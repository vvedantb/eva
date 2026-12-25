import { expect, test } from "bun:test";
import { pullRequestCardView } from "./pullRequestCardView";

const stored = { title: "Fix login", status: "open" as const, draft: false };

test("Eva's row shows while GitHub is still answering", () => {
  expect(pullRequestCardView(stored, { status: "pending" })).toEqual({
    kind: "stored",
    card: stored,
    waitingForGithub: true,
  });
});

test("a GitHub failure keeps Eva's row", () => {
  expect(pullRequestCardView(stored, { status: "error" })).toEqual({
    kind: "stored",
    card: stored,
    waitingForGithub: false,
  });
});

test("a GitHub failure that beats Eva's row does not flash an error", () => {
  expect(pullRequestCardView(undefined, { status: "error" }).kind).toBe(
    "loading",
  );
});

test("without a row, a failure and a refusal still say so", () => {
  expect(pullRequestCardView(null, { status: "error" }).kind).toBe("failed");
  expect(
    pullRequestCardView(null, { status: "success", data: null }).kind,
  ).toBe("noAccess");
});
