import type { FunctionReturnType } from "convex/server";
import type { api } from "@eva/backend";

type StoredCard = FunctionReturnType<typeof api.pullRequests.getStoredCard>;
type GithubCard = FunctionReturnType<typeof api.github.getPullRequestCard>;

export type GithubAnswer =
  | { status: "pending" }
  | { status: "error" }
  | { status: "success"; data: GithubCard };

export type PullRequestCardView =
  | { kind: "loading" }
  | { kind: "failed" }
  | { kind: "noAccess" }
  | {
      kind: "stored";
      card: NonNullable<StoredCard>;
      waitingForGithub: boolean;
    }
  | { kind: "github"; card: NonNullable<GithubCard> };

/** `stored` is undefined while Eva's own row is still loading. */
export function pullRequestCardView(
  stored: StoredCard | undefined,
  github: GithubAnswer,
): PullRequestCardView {
  if (github.status === "success" && github.data !== null) {
    return { kind: "github", card: github.data };
  }
  if (stored === undefined) return { kind: "loading" };
  if (stored !== null) {
    return {
      kind: "stored",
      card: stored,
      waitingForGithub: github.status === "pending",
    };
  }
  if (github.status === "pending") return { kind: "loading" };
  return { kind: github.status === "error" ? "failed" : "noAccess" };
}
