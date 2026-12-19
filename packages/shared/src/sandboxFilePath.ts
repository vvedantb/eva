const SANDBOX_REPO_PREFIXES = ["/tmp/repo/", "/workspace/repo/"] as const;

const WORKSPACE_PREFIX = "/tmp/workspace/";

export function workspaceRepoName(path: string): string | null {
  if (!path.startsWith(WORKSPACE_PREFIX)) return null;
  const rest = path.slice(WORKSPACE_PREFIX.length);
  const slash = rest.indexOf("/");
  if (slash <= 0) return null;
  return rest.slice(0, slash);
}

export function workspaceRootPath(path: string): string | null {
  const repoName = workspaceRepoName(path);
  return repoName === null ? null : `${WORKSPACE_PREFIX}${repoName}`;
}

export function toRepoRelativePath(path: string): string {
  for (const prefix of SANDBOX_REPO_PREFIXES) {
    if (path.startsWith(prefix)) {
      return path.slice(prefix.length);
    }
  }
  return path;
}

export function toSandboxFilePath(path: string): string {
  const trimmed = path.trim();
  if (trimmed.length === 0) return trimmed;
  if (trimmed.startsWith("/")) return trimmed;
  return `${SANDBOX_REPO_PREFIXES[0]}${trimmed}`;
}
