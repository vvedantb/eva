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
  return app.rootDirectory?.split("/").pop() ?? app.name;
}

export function repoDisplayLabel(repo: { label?: string; name: string; rootDirectory?: string }): string {
  const custom = repo.label?.trim();
  if (custom) return custom;
  return appLeafName(repo);
}
