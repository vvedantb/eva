import type { Doc } from "../_generated/dataModel";
import { FALLBACK_GIT_BASE_BRANCH } from "@eva/shared";

type SessionBaseBranchSource = Pick<Doc<"sessions">, "baseBranch">;
type RepoBaseBranchSource =
  | Pick<Doc<"githubRepos">, "defaultBaseBranch">
  | null
  | undefined;

export function resolveSessionBaseBranch(
  session: SessionBaseBranchSource,
  repo: RepoBaseBranchSource,
): string {
  return (
    session.baseBranch?.trim() ||
    repo?.defaultBaseBranch?.trim() ||
    FALLBACK_GIT_BASE_BRANCH
  );
}
