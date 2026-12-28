export type RepoTileSlot = 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8;

const SLOT_BY_BUCKET: Record<number, RepoTileSlot> = {
  0: 1,
  1: 6,
  2: 4,
  3: 5,
  4: 2,
  5: 3,
  6: 7,
  7: 8,
};

export function repoTileSlot(seed: string): RepoTileSlot {
  let bucket = 0;
  for (let i = 0; i < seed.length; i++) {
    bucket = (bucket + seed.charCodeAt(i)) % 8;
  }
  return SLOT_BY_BUCKET[bucket] ?? 1;
}

export function appLeafName(app: { name: string; rootDirectory?: string }): string {
  const leaf = app.rootDirectory?.trim().replace(/\/+$/, "").split("/").pop();
  return leaf || app.name;
}

export function groupByGithubRepo<T extends { owner: string; name: string }>(repos: T[]): T[][] {
  const groups = new Map<string, T[]>();
  for (const repo of repos) {
    const key = `${repo.owner}/${repo.name}`;
    groups.set(key, [...(groups.get(key) ?? []), repo]);
  }
  return [...groups.values()];
}

export function githubRepoPrimaryApp<T extends { rootDirectory?: string }>(apps: T[]): T {
  return apps.find((app) => !app.rootDirectory) ?? apps[0];
}

export function repoDisplayLabel(repo: { label?: string; name: string; rootDirectory?: string }): string {
  const custom = repo.label?.trim();
  if (custom) return custom;
  return appLeafName(repo);
}
