import { describe, expect, test } from "bun:test";
import { planBranchPublish, type CheckoutFacts } from "./branchPublish";

const chatBranch = "eva/session-abc";
const facts = (overrides: Partial<CheckoutFacts>): CheckoutFacts => ({
  currentBranch: chatBranch,
  chatBranch,
  chatBranchExists: true,
  pinned: false,
  strayCommits: 0,
  ...overrides,
});

describe("planBranchPublish", () => {
  test("publishes the chat branch", () => {
    expect(planBranchPublish(facts({}))).toEqual({
      action: "publish",
      branch: chatBranch,
    });
  });

  test("publishes a side branch unless the chat branch is pinned", () => {
    const side = `${chatBranch}-fix`;
    expect(planBranchPublish(facts({ currentBranch: side }))).toEqual({
      action: "publish",
      branch: side,
    });
    expect(
      planBranchPublish(facts({ currentBranch: side, pinned: true })).action,
    ).toBe("skip");
  });

  test("switches a detached HEAD back to the chat branch", () => {
    for (const currentBranch of ["", "HEAD"]) {
      expect(planBranchPublish(facts({ currentBranch })).action).toBe(
        "switch-to-chat",
      );
    }
  });

  test("refuses a detached HEAD that holds commits on no branch", () => {
    expect(
      planBranchPublish(facts({ currentBranch: "", strayCommits: 2 })).action,
    ).toBe("refuse");
  });

  test("never publishes another chat's branch", () => {
    expect(
      planBranchPublish(facts({ currentBranch: "eva/session-other" })).action,
    ).toBe("refuse");
  });

  test("creates a missing chat branch from another branch", () => {
    expect(
      planBranchPublish(
        facts({ currentBranch: "main", chatBranchExists: false }),
      ).action,
    ).toBe("create-chat");
  });
});
