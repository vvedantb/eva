import { api } from "@eva/backend";
import { useMutation } from "convex/react";

/**
 * `githubRepos.updateConfig` with the row patched in `githubRepos.list` at
 * once, as the web patches its repo query, so a switch or pick shows before
 * the server answers. A blank label clears it, as the server does.
 */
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
