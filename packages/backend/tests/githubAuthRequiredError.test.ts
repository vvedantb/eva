import { describe, expect, test } from "bun:test";
import { ConvexError } from "convex/values";
import { GITHUB_AUTH_REQUIRED, isGitHubAuthRequiredError } from "../convex/_github/authErrors";

describe("isGitHubAuthRequiredError", () => {
  test("matches a ConvexError carrying the sentinel", () => {
    expect(isGitHubAuthRequiredError(new ConvexError(GITHUB_AUTH_REQUIRED))).toBe(true);
  });

  test("matches by data when production redacts the message", () => {
    const error = new ConvexError(GITHUB_AUTH_REQUIRED);
    error.message = "Server Error";
    expect(isGitHubAuthRequiredError(error)).toBe(true);
  });

  test("matches a plain Error with the sentinel message", () => {
    expect(isGitHubAuthRequiredError(new Error(GITHUB_AUTH_REQUIRED))).toBe(true);
  });

  test("rejects other errors and non-errors", () => {
    expect(isGitHubAuthRequiredError(new Error("Server Error"))).toBe(false);
    expect(
      isGitHubAuthRequiredError(new Error("Not authorized to inspect this installation")),
    ).toBe(false);
    expect(isGitHubAuthRequiredError(new ConvexError("other"))).toBe(false);
    expect(isGitHubAuthRequiredError(null)).toBe(false);
    expect(isGitHubAuthRequiredError(GITHUB_AUTH_REQUIRED)).toBe(false);
  });
});
