import type { ChatEntityKind } from "@eva/backend";

export type RepoPathFields = { owner: string; name: string; rootDirectory?: string };

export const REPO_SECTIONS: ReadonlySet<string> = new Set([
  "projects",
  "documents",
  "docs",
  "reviews",
  "sessions",
  "quick-tasks",
  "settings",
  "testing-arena",
  "stats",
  "today",
  "automations",
  "inbox",
  "drafts",
]);

export function repoBasePath(repo: RepoPathFields): string {
  if (!repo.rootDirectory) return `/${repo.owner}/${repo.name}`;
  const appName = repo.rootDirectory.split("/").pop();
  if (!appName) return `/${repo.owner}/${repo.name}`;
  if (REPO_SECTIONS.has(appName)) return `/${repo.owner}/${repo.name}--${appName}`;
  return `/${repo.owner}/${repo.name}/${appName}`;
}

export const ENTITY_SECTION = {
  session: "sessions",
  project: "projects",
} as const satisfies Record<ChatEntityKind, string>;

export function entityHref(
  kind: ChatEntityKind,
  repo: RepoPathFields,
  numId: number | undefined,
): string {
  const section = `${repoBasePath(repo)}/${ENTITY_SECTION[kind]}`;
  return numId === undefined ? section : `${section}/${numId}`;
}

const LINKABLE_SECTIONS = ["sessions", "quick-tasks", "projects", "docs"] as const;
export type EvaLinkSection = (typeof LINKABLE_SECTIONS)[number];

function linkableSection(segment: string | undefined): EvaLinkSection | null {
  if (segment === "documents") return "docs";
  return LINKABLE_SECTIONS.find((section) => section === segment) ?? null;
}

export interface EvaEntityLink {
  owner: string;
  name: string;
  appName?: string;
  section: EvaLinkSection;
  numId: number;
}

export function parseEvaEntityLink(
  href: string,
  appOrigin: string,
): EvaEntityLink | null {
  let pathname: string;
  if (href.startsWith("/") && !href.startsWith("//")) {
    pathname = href.split(/[?#]/)[0] ?? "";
  } else if (URL.canParse(href) && new URL(href).origin === appOrigin) {
    pathname = new URL(href).pathname;
  } else {
    return null;
  }
  const [owner, name, third, fourth, fifth] = pathname.split("/").slice(1);
  if (!owner || !name) return null;
  const direct = linkableSection(third);
  const nested = direct === null ? linkableSection(fourth) : null;
  const section = direct ?? nested;
  const numText = direct !== null ? fourth : fifth;
  if (section === null || !numText || !/^\d+$/.test(numText)) return null;
  return {
    owner,
    name,
    ...(nested !== null && third ? { appName: third } : {}),
    section,
    numId: Number(numText),
  };
}

export function parseEvaDocLink(
  href: string,
  appOrigin: string,
): EvaEntityLink | null {
  const link = parseEvaEntityLink(href, appOrigin);
  return link?.section === "docs" ? link : null;
}

export function parseEvaTaskLink(
  href: string,
  appOrigin: string,
): EvaEntityLink | null {
  const link = parseEvaEntityLink(href, appOrigin);
  return link?.section === "quick-tasks" ? link : null;
}

export function projectEvaPath(basePath: string, projectNumId: number | string, panel?: string): string {
  const path = `${basePath}/projects/${projectNumId}/eva`;
  return panel === undefined ? path : `${path}/${panel}`;
}

export function projectEvaHref(repo: RepoPathFields, projectNumId: number, panel?: string): string {
  return projectEvaPath(repoBasePath(repo), projectNumId, panel);
}

export function projectDetailsPath(basePath: string, projectNumId: number | string): string {
  return `${basePath}/projects/${projectNumId}/details`;
}

export function projectTaskPath(
  basePath: string,
  projectNumId: number | string,
  taskNumId: number,
  panelTab?: string,
): string {
  const path = `${basePath}/projects/${projectNumId}/${taskNumId}`;
  return panelTab === undefined ? path : `${path}/${panelTab}`;
}

export function projectTaskHref(repo: RepoPathFields, projectNumId: number, taskNumId: number): string {
  return projectTaskPath(repoBasePath(repo), projectNumId, taskNumId);
}

/**
 * `tab` of a session that moved to `ownerHref`: its project task page, or its
 * project page, whose tabs sit under `/eva`.
 */
export function ownerPageTabHref(ownerHref: string, tab: string | undefined): string {
  if (tab === undefined) return ownerHref;
  return parseProjectTaskHref(ownerHref) === null
    ? `${ownerHref}/eva/${tab}`
    : `${ownerHref}/${tab}`;
}

export interface ProjectTaskLink {
  projectNumId: number;
  taskNumId: number;
}

const isDigits = (text: string | null | undefined): text is string => text != null && /^\d+$/.test(text);

export function parseProjectTaskHref(href: string): ProjectTaskLink | null {
  const [path = "", query = ""] = (href.split("#")[0] ?? "").split("?");
  const segments = path.split("/");
  const index = segments.findIndex((segment, at) => segment === "projects" && isDigits(segments[at + 1]));
  if (index < 0) return null;
  const projectText = segments[index + 1];
  const after = segments[index + 2];
  const taskText = isDigits(after) ? after : new URLSearchParams(query).get("task");
  if (!isDigits(projectText) || !isDigits(taskText)) return null;
  return { projectNumId: Number(projectText), taskNumId: Number(taskText) };
}
