import { REPO_SECTIONS, repoBasePath } from "@eva/shared";

const NON_REPO_PATH_PREFIXES = new Set([
  "home",
  "sign-in",
  "sign-up",
  "setup",
  "teams",
  "inbox",
  "artifacts",
  "sessions",
  "automations",
  "api",
  "settings",
  "testing",
  "agent-callback",
  "mcp",
  "p",
]);

export function repoHref(
  owner: string,
  name: string,
  rootDirectory?: string,
): string {
  return repoBasePath({ owner, name, rootDirectory });
}

export function appSettingsHref(
  repo: { owner: string; name: string; rootDirectory?: string },
  subPath = "/config",
): string {
  return `${repoHref(repo.owner, repo.name, repo.rootDirectory)}/settings${subPath}`;
}

export function repoPublicHref(
  owner: string,
  name: string,
  rootDirectory?: string,
): string {
  return repoHref(owner, name, rootDirectory);
}

export function encodeRepoParam(name: string, rootDirectory?: string): string {
  const appName = rootDirectory?.split("/").pop();
  return appName ? `${name}--${appName}` : name;
}

export function decodeRepoParam(repoParam: string): {
  name: string;
  appName: string | undefined;
} {
  const parts = repoParam.split("--");
  return {
    name: parts[0],
    appName: parts.length > 1 ? parts[1] : undefined,
  };
}

export function toInternalRepoHref(href: string): string {
  const { pathname, suffix } = splitHref(href);
  const segments = pathname.split("/").filter(Boolean);
  if (
    segments.length >= 3 &&
    !NON_REPO_PATH_PREFIXES.has(segments[0]) &&
    !REPO_SECTIONS.has(segments[2]) &&
    !segments[1].includes("--")
  ) {
    const [owner, repo, app, ...rest] = segments;
    const restPath = rest.length > 0 ? `/${rest.join("/")}` : "";
    return `/${owner}/${repo}--${app}${restPath}${suffix}`;
  }
  return href;
}

export function toDisplayRepoHref(href: string): string {
  const { pathname, suffix } = splitHref(href);
  const segments = pathname.split("/").filter(Boolean);
  if (segments.length >= 2 && segments[1].includes("--")) {
    const [name, appName] = segments[1].split("--", 2);
    if (appName && !REPO_SECTIONS.has(appName)) {
      const rest = segments.length > 2 ? `/${segments.slice(2).join("/")}` : "";
      return `/${segments[0]}/${name}/${appName}${rest}${suffix}`;
    }
  }
  return href;
}

/**
 * Turn a stored href into the arguments TanStack `navigate` actually reads.
 *
 * The router never splits a query string out of `to` — it resolves the whole
 * string as a pathname, so `/o/r/quick-tasks/3?comment=abc` matches nothing.
 * Search has to be handed over separately, which is what this does, on top of
 * the `repo--app` rewrite every stored href needs anyway.
 */
export function hrefToNavigateOptions(href: string): {
  to: string;
  search: Record<string, string>;
} {
  const internal = toInternalRepoHref(href);
  const { pathname, suffix } = splitHref(internal);
  if (!suffix.startsWith("?")) return { to: internal, search: {} };
  const [query] = suffix.slice(1).split("#");
  const search: Record<string, string> = {};
  for (const [key, value] of new URLSearchParams(query)) {
    search[key] = value;
  }
  return { to: pathname, search };
}

function splitHref(href: string): { pathname: string; suffix: string } {
  const qIdx = href.indexOf("?");
  const hIdx = href.indexOf("#");
  const end =
    qIdx >= 0 && hIdx >= 0
      ? Math.min(qIdx, hIdx)
      : qIdx >= 0
        ? qIdx
        : hIdx >= 0
          ? hIdx
          : href.length;
  return {
    pathname: href.substring(0, end),
    suffix: href.substring(end),
  };
}
