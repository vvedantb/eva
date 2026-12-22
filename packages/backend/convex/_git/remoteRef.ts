import { errorMessage } from "@vvedantb/server";

export function isMissingRemoteRefError(message: string): boolean {
  const lower = message.toLowerCase();
  return (
    lower.includes("couldn't find remote ref") ||
    lower.includes("could not find remote ref")
  );
}

export function isMissingRemoteRefFetchFailure(error: unknown): boolean {
  const message = errorMessage(error);
  return isMissingRemoteRefError(message);
}
