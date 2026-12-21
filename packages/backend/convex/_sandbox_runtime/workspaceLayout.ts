export const WORKSPACE_ROOT = "/tmp/workspace";

export const PRIMARY_REPO_DIR = "/tmp/repo";

export function linkedRepoDir(name: string): string {
  return `${WORKSPACE_ROOT}/${name}`;
}

export function primaryLinkPath(name: string): string {
  return `${WORKSPACE_ROOT}/${name}`;
}

export function repoNameFromWorkspacePath(path: string): string | null {
  const prefix = `${WORKSPACE_ROOT}/`;
  if (!path.startsWith(prefix)) return null;
  const name = path.slice(prefix.length).split("/")[0];
  return name ? name : null;
}
