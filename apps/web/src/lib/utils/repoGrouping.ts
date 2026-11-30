import type { FunctionReturnType } from "convex/server";
import type { api } from "@eva/backend";

/** A single repo row from `githubRepos.list` (root repo or a monorepo app). */
export type RepoWithLogo = FunctionReturnType<
  typeof api.githubRepos.list
>[number];

export { appLeafName, repoDisplayLabel } from "@eva/shared";

/** Matches a monorepo app row to the URL `appName` segment. */
export function appMatchesLabel(app: RepoWithLogo, appName: string): boolean {
  const leaf = app.rootDirectory?.split("/").pop();
  return leaf === appName || app.rootDirectory === appName;
}

/** Apps grouped by GitHub repo (`owner/name`), in list order. */
export function groupByGithubRepo(repos: RepoWithLogo[]): RepoWithLogo[][] {
  const groups = new Map<string, RepoWithLogo[]>();
  for (const repo of repos) {
    const key = `${repo.owner}/${repo.name}`;
    groups.set(key, [...(groups.get(key) ?? []), repo]);
  }
  return [...groups.values()];
}

/** The app that stands for a GitHub repo: its root app, else the first. */
export function githubRepoPrimaryApp(apps: RepoWithLogo[]): RepoWithLogo {
  return apps.find((app) => !app.rootDirectory) ?? apps[0];
}
