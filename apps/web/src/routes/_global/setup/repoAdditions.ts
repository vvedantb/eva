type Addition =
  | { phase: "adding" }
  | { phase: "added" }
  | { phase: "failed"; reason: string };
export type RepoAdditions = Readonly<Record<string, Addition | undefined>>;

export function updateAddition(
  state: RepoAdditions,
  event: { key: string } & Addition,
): RepoAdditions {
  const { key, ...next } = event;
  const previous = state[key];
  if (next.phase === "adding") {
    if (previous && previous.phase !== "failed") return state;
  } else if (previous?.phase !== "adding") return state;
  return { ...state, [key]: next };
}

export function repoAdditionKey(fullName: string, path?: string) {
  return path ? `${fullName}:${path}` : fullName;
}

export function pendingRoots<T extends { fullName: string }>(
  repos: T[],
  additions: RepoAdditions,
) {
  return repos.filter(({ fullName }) => {
    const entry = additions[fullName];
    return !entry || entry.phase === "failed";
  });
}
