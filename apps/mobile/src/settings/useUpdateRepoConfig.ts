import { api } from "@eva/backend";
import { useMutation } from "convex/react";

export function useUpdateRepoConfig() {
  return useMutation(api.githubRepos.updateConfig).withOptimisticUpdate((store, args) => {
    const { repoId, label, ...fields } = args;
    const list = store.getQuery(api.githubRepos.list, {});
    if (list === undefined) return;
    store.setQuery(
      api.githubRepos.list,
      {},
      list.map((row) =>
        row._id === repoId
          ? { ...row, ...fields, ...(label === undefined ? {} : { label: label.trim() || undefined }) }
          : row,
      ),
    );
  });
}
