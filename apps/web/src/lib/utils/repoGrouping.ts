import type { FunctionReturnType } from "convex/server";
import type { api } from "@eva/backend";
import { repoDisplayLabel } from "@eva/shared";

export type RepoWithLogo = FunctionReturnType<
  typeof api.githubRepos.list
>[number];

export { appLeafName, repoDisplayLabel } from "@eva/shared";

export function appMatchesLabel(app: RepoWithLogo, appName: string): boolean {
  const leaf = app.rootDirectory?.split("/").pop();
  return leaf === appName || app.rootDirectory === appName;
}

export function groupByGithubRepo(repos: RepoWithLogo[]): RepoWithLogo[][] {
  const groups = new Map<string, RepoWithLogo[]>();
  for (const repo of repos) {
    const key = `${repo.owner}/${repo.name}`;
    groups.set(key, [...(groups.get(key) ?? []), repo]);
  }
  return [...groups.values()];
}

export function githubRepoPrimaryApp(apps: RepoWithLogo[]): RepoWithLogo {
  return apps.find((app) => !app.rootDirectory) ?? apps[0];
}

export function githubRepoLabel(apps: RepoWithLogo[]): string {
  const primary = githubRepoPrimaryApp(apps);
  return apps.length > 1 ? primary.name : repoDisplayLabel(primary);
}
