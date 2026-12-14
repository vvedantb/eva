import { useSimpleViewPart } from "@eva/shared/experimentalFlags";
import { useQuery } from "convex-helpers/react/cache/hooks";
import { api, type PrOwnerRef } from "@eva/backend";
import type { PrMenuPullRequest } from "./PrActionsSubmenus";

/**
 * A chat's PR rows for its menus, primary first. Simple view hides git and PR
 * plumbing, so it skips the query and returns none. Menus mount their content
 * on open, so a list of cards pays for this only on the card opened.
 */
export function useOwnerPullRequests(
  owner: PrOwnerRef | undefined,
): readonly PrMenuPullRequest[] {
  const hideGitDetails = useSimpleViewPart("gitDetails");
  const rows = useQuery(
    api.pullRequests.listForOwner,
    owner !== undefined && !hideGitDetails ? { owner } : "skip",
  );
  return rows ?? [];
}
