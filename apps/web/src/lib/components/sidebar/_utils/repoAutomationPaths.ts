import { repoBasePaths } from "@/lib/components/sidebar/_utils/repoSessionPaths";
import type { RepoWithLogo } from "@/lib/utils/repoGrouping";

export function automationMatchesPath(
  repo: RepoWithLogo,
  pathSegment: string | null | undefined,
  pathname: string,
): boolean {
  if (!pathSegment) return false;
  return repoBasePaths(repo).some((base) => {
    const href = `${base}/automations/${pathSegment}`;
    return pathname === href || pathname.startsWith(`${href}/`);
  });
}

export function automationsHubHref(repo: RepoWithLogo): string {
  return `${repoBasePaths(repo)[0]}/automations`;
}

export function isAutomationsHubPath(
  repo: RepoWithLogo,
  pathname: string,
): boolean {
  return repoBasePaths(repo).some((base) => pathname === `${base}/automations`);
}
