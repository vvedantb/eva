import { useQuery } from "convex-helpers/react/cache/hooks";
import { api, type Id } from "@eva/backend";
import { useNewWork } from "@/lib/components/new-work/useNewWork";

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
