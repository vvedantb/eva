export const PR_REVIEW_SWITCH = {
  title: "Review PRs automatically",
  description: "A second model reviews each PR once. This uses your Cursor or Claude plan.",
};

export function isAppRepo(repo: { rootDirectory?: string }): boolean {
  return repo.rootDirectory !== undefined;
}

export function extractHostname(raw: string): string {
  try {
    const url = new URL(raw.includes("://") ? raw : `https://${raw}`);
    return url.hostname;
  } catch {
    return raw;
  }
}

export function withAddedDomain(domains: readonly string[], raw: string): string[] | null {
  const trimmed = raw.trim().toLowerCase();
  if (!trimmed) return null;
  const hostname = extractHostname(trimmed);
  return domains.includes(hostname) ? null : [...domains, hostname];
}
