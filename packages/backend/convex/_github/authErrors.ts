import { ConvexError } from "convex/values";

export const GITHUB_AUTH_REQUIRED = "GitHub authorization required";

export function isGitHubAuthRequiredError(error: unknown): boolean {
  if (error instanceof ConvexError) return error.data === GITHUB_AUTH_REQUIRED;
  return error instanceof Error && error.message.includes(GITHUB_AUTH_REQUIRED);
}
