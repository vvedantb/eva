import type { Doc } from "@eva/backend";

export type PrState = Doc<"pullRequests">["state"];

export type LivePrState = Extract<PrState, "draft" | "open">;

export function isLivePrState(
  state: PrState | undefined,
): state is LivePrState {
  return state === "draft" || state === "open";
}

export function combineRepoPrStates(
  states: readonly PrState[],
): PrState | undefined {
  if (states.length === 0) return undefined;
  if (states.includes("open")) return "open";
  if (states.includes("draft")) return "draft";
  return states.every((state) => state === "merged") ? "merged" : "closed";
}

export type PrStateTone = "success" | "codeReview" | "destructive" | "muted";

export function prStateLabel(state: PrState | undefined): string {
  switch (state) {
    case "open":
      return "Open";
    case "merged":
      return "Merged";
    case "closed":
      return "Closed";
    case "draft":
      return "Draft";
    default:
      return "PR";
  }
}

export function prStateTone(state: PrState | undefined): PrStateTone {
  switch (state) {
    case "open":
      return "success";
    case "merged":
      return "codeReview";
    case "closed":
      return "destructive";
    default:
      return "muted";
  }
}

export function orderPrsLiveFirst<T extends { state: PrState }>(prs: readonly T[]): T[] {
  return [...prs].sort((a, b) => Number(isLivePrState(b.state)) - Number(isLivePrState(a.state)));
}

export function pullRequestRepoLabel(
  pr: { repoOwner: string; repoName: string },
  prs: readonly { repoId: string }[],
): string | undefined {
  return new Set(prs.map((row) => row.repoId)).size > 1
    ? `${pr.repoOwner}/${pr.repoName}`
    : undefined;
}

export function prWatchActionLabel(watching: boolean): string {
  return watching ? "Stop watching" : "Watch for updates";
}

export function prWatchErrorMessage(watching: boolean): string {
  return watching
    ? "Could not watch this pull request"
    : "Could not stop watching this pull request";
}

export function pullRequestsMenuLabel(count: number): string {
  return `Pull requests (${count})`;
}
