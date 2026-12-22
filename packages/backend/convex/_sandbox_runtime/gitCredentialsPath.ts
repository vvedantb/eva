export type RepoPath = { owner: string; name: string };

export type CredentialInstallations = {
  installationId: number;
  installationIds?: number[];
};

export function parseRepoPath(path: string): RepoPath | null {
  const segments = path
    .trim()
    .replace(/\.git$/i, "")
    .split("/")
    .filter((segment) => segment.length > 0);
  if (segments.length < 2) return null;
  const [owner, name] = segments;
  return { owner, name };
}

export function allowedInstallationIds(
  credential: CredentialInstallations,
): number[] {
  const ids = credential.installationIds;
  return ids && ids.length > 0 ? ids : [credential.installationId];
}

export function isInstallationAllowed(
  installationId: number,
  credential: CredentialInstallations,
): boolean {
  return allowedInstallationIds(credential).includes(installationId);
}
