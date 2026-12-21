import { useSimpleViewPart } from "@eva/shared/experimentalFlags";
import { useQuery } from "convex-helpers/react/cache/hooks";
import { api, type PrOwnerRef } from "@eva/backend";
import type { PrMenuPullRequest } from "./PrActionsSubmenus";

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
