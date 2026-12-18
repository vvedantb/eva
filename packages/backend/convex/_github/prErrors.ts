import { errorMessage } from "@vvedantb/server";

export function isBranchNotAheadError(error: unknown): boolean {
  const message = errorMessage(error);
  return (
    message.includes("is not ahead of") ||
    message.includes("No commits between")
  );
}

export function isPullRequestAlreadyExistsError(error: unknown): boolean {
  return /pull request already exists/i.test(errorMessage(error));
}
