import { useState } from "react";
import { FALLBACK_GIT_BASE_BRANCH } from "@eva/shared";
import { useRepo } from "@/lib/contexts/RepoContext";

export function useBaseBranchState(initialBranch?: string) {
  const { repo } = useRepo();
  const repoDefaultBranch = repo.defaultBaseBranch ?? FALLBACK_GIT_BASE_BRANCH;
  const [baseBranch, setBaseBranch] = useState(
    initialBranch ?? repoDefaultBranch,
  );

  const [prevRepoId, setPrevRepoId] = useState(repo._id);
  if (repo._id !== prevRepoId) {
    setPrevRepoId(repo._id);
    setBaseBranch(repoDefaultBranch);
  }

  return { baseBranch, setBaseBranch, repoDefaultBranch };
}
