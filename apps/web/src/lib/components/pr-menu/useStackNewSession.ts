import { useNavigate } from "@tanstack/react-router";
import { useQuery } from "convex-helpers/react/cache/hooks";
import { api, type Id } from "@eva/backend";
import { repoHref, toInternalRepoHref } from "@/lib/utils/repoUrl";

export function useStackNewSession() {
  const navigate = useNavigate();
  const repos = useQuery(api.githubRepos.list, {});
  const find = (repoId: Id<"githubRepos">) =>
    repos?.find((repo) => repo._id === repoId);

  return {
    canStack: (repoId: Id<"githubRepos">) => find(repoId) !== undefined,
    stack: (pr: {
      repoId: Id<"githubRepos">;
      prNumber: number;
      headRef: string;
    }) => {
      const repo = find(pr.repoId);
      if (repo === undefined) return;
      const basePath = repoHref(repo.owner, repo.name, repo.rootDirectory);
      void navigate({
        to: toInternalRepoHref(`${basePath}/sessions`),
        search: { stackOn: pr.prNumber, stackBase: pr.headRef },
      });
    },
  };
}
