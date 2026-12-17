import { describe, expect, test } from "bun:test";
import type { PrState } from "@eva/shared";
import {
  canSendSessionForReview,
  isSessionSidebarActive,
} from "./sessionReadOnly";

describe("session list state", () => {
  test("Mark as Done removes a session from Active", () => {
    expect(isSessionSidebarActive({ archived: true })).toBe(false);
  });

  test("a non-archived session stays active whatever its PR state", () => {
    expect(isSessionSidebarActive({})).toBe(true);
    expect(isSessionSidebarActive({ archived: false })).toBe(true);
  });

  test("send for review needs a branch and a PR not already out for review", () => {
    expect(canSendSessionForReview({ branchName: "eva/x" })).toBe(true);
    expect(
      canSendSessionForReview({ branchName: "eva/x", prState: "draft" }),
    ).toBe(true);
    expect(canSendSessionForReview({})).toBe(false);
  });

  test.each<PrState>(["open", "merged", "closed"])(
    "%s PR is past send for review",
    (prState) => {
      expect(canSendSessionForReview({ branchName: "eva/x", prState })).toBe(
        false,
      );
    },
  );
});
