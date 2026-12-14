import type { Id } from "@eva/backend";
import type { FunctionReference } from "convex/server";

type RepoQuery = FunctionReference<
  "query",
  "public",
  { repoId: Id<"githubRepos"> }
>;

export function perRepoQueries<Query extends RepoQuery>(
  repos: readonly { _id: Id<"githubRepos"> }[] | undefined,
  query: Query,
) {
  const requests: Record<
    string,
    { query: Query; args: { repoId: Id<"githubRepos"> } }
  > = {};
  for (const repo of repos ?? []) {
    requests[repo._id] = { query, args: { repoId: repo._id } };
  }
  return requests;
}
