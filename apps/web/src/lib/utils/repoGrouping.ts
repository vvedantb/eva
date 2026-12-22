import type { FunctionReturnType } from "convex/server";
import type { api } from "@eva/backend";

export type RepoWithLogo = FunctionReturnType<
  typeof api.githubRepos.list
>[number];

export {
  appLeafName,
  githubRepoPrimaryApp,
  groupByGithubRepo,
  repoDisplayLabel,
} from "@eva/shared";

export function appMatchesLabel(app: RepoWithLogo, appName: string): boolean {
  const leaf = app.rootDirectory?.split("/").pop();
  return leaf === appName || app.rootDirectory === appName;
}
