export type AppRepoPickFields = {
  rootDirectory?: string;
  hidden?: boolean;
  connectedBy?: string;
};

export function pickDefaultVisibleAppRepo<T extends AppRepoPickFields>(
  siblings: Array<T>,
): T | undefined {
  const visible = siblings.filter(
    (repo) => repo.rootDirectory !== undefined && repo.hidden !== true,
  );
  const webApp = visible.find(
    (repo) =>
      repo.rootDirectory === "web" || repo.rootDirectory?.endsWith("/web"),
  );
  if (webApp) return webApp;

  const connected = visible.find((repo) => repo.connectedBy !== undefined);
  if (connected) return connected;

  return visible[0];
}

export async function pickSandboxRepoId<TId extends string>(
  workflowRepoId: TId,
  siblings: Array<AppRepoPickFields & { _id: TId }>,
  hasVercelProjectId: (repoId: TId) => Promise<boolean>,
): Promise<TId> {
  if (await hasVercelProjectId(workflowRepoId)) {
    return workflowRepoId;
  }

  const preferred = pickDefaultVisibleAppRepo(siblings);
  if (preferred && (await hasVercelProjectId(preferred._id))) {
    return preferred._id;
  }

  for (const sibling of siblings) {
    if (sibling._id === workflowRepoId) continue;
    if (sibling.rootDirectory === undefined) continue;
    if (await hasVercelProjectId(sibling._id)) {
      return sibling._id;
    }
  }

  return preferred?._id ?? workflowRepoId;
}

export async function pickSnapshotCredentialRepoId<TId extends string>(
  workflowRepoId: TId,
  siblings: Array<AppRepoPickFields & { _id: TId }>,
  hasVercelProjectId: (repoId: TId) => Promise<boolean>,
): Promise<TId> {
  if (await hasVercelProjectId(workflowRepoId)) {
    return workflowRepoId;
  }
  const workflow = siblings.find((repo) => repo._id === workflowRepoId);
  if (workflow?.rootDirectory !== undefined) {
    return workflowRepoId;
  }
  return pickSandboxRepoId(workflowRepoId, siblings, hasVercelProjectId);
}
