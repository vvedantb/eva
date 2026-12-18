import { useQuery } from "convex-helpers/react/cache/hooks";
import { api, type Id } from "@eva/backend";
import { useNewWork } from "@/lib/components/new-work/useNewWork";

/**
 * "Stack a new session" on a pull request: opens the New dialog on the PR's
 * app and head branch, and the session's PR then joins that PR's GitHub
 * stack (`linkSessionPrToStack`). The repo comes from the cached repo list
 * rather than the route, so the global sidebar's menus can offer it too.
 */
export function useStackNewSession() {
  const newWork = useNewWork();
  const repos = useQuery(api.githubRepos.list, {});
  const canStack = (repoId: Id<"githubRepos">) =>
    repos?.some((repo) => repo._id === repoId) ?? false;

  return {
    canStack,
    stack: (pr: {
      repoId: Id<"githubRepos">;
      prNumber: number;
      headRef: string;
    }) => {
      if (!canStack(pr.repoId)) return;
      newWork.open({
        repoId: pr.repoId,
        stack: { prNumber: pr.prNumber, headRef: pr.headRef },
      });
    },
  };
}
