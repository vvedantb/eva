/** True when the repo row is a monorepo sub-app (has a root directory). */
export function isAppRepo(repo: { rootDirectory?: string }): boolean {
  return repo.rootDirectory !== undefined;
}

/** Normalizes a domain or URL input to a hostname for repo domain matching. */
export function extractHostname(raw: string): string {
  try {
    const url = new URL(raw.includes("://") ? raw : `https://${raw}`);
    return url.hostname;
  } catch {
    return raw;
  }
}

/** The domains with `raw` added as a hostname, or null when it is blank or already there. */
export function withAddedDomain(domains: readonly string[], raw: string): string[] | null {
  const trimmed = raw.trim().toLowerCase();
  if (!trimmed) return null;
  const hostname = extractHostname(trimmed);
  return domains.includes(hostname) ? null : [...domains, hostname];
}
