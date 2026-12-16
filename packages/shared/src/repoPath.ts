import type { ChatEntityKind } from "@eva/backend";

export type RepoPathFields = { owner: string; name: string; rootDirectory?: string };

/** Path segments that are repo sections, not monorepo app names. */
export const REPO_SECTIONS: ReadonlySet<string> = new Set([
  "projects",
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

/**
 * Web path prefix for a githubRepos row. A monorepo app adds its folder name
 * (`/owner/name/app`). An app named like a repo section keeps the router form
 * (`/owner/name--app`), because `/owner/name/docs` is the repo's Docs page.
 */
export function repoBasePath(repo: RepoPathFields): string {
  if (!repo.rootDirectory) return `/${repo.owner}/${repo.name}`;
  const appName = repo.rootDirectory.split("/").pop();
  if (!appName) return `/${repo.owner}/${repo.name}`;
  if (REPO_SECTIONS.has(appName)) return `/${repo.owner}/${repo.name}--${appName}`;
  return `/${repo.owner}/${repo.name}/${appName}`;
}

/** Repo section that lists each chat kind: `/owner/name/<section>/<numId>`. */
export const ENTITY_SECTION = {
  session: "sessions",
  task: "quick-tasks",
  project: "projects",
} as const satisfies Record<ChatEntityKind, string>;

/**
 * Web path of one session, quick task or project, keyed by its per-repo numId.
 * Without a numId (still awaiting backfill) it is the kind's section list.
 */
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
  return LINKABLE_SECTIONS.find((section) => section === segment) ?? null;
}

/** An in-app link to one session, quick task, project or doc. */
export interface EvaEntityLink {
  owner: string;
  name: string;
  appName?: string;
  section: EvaLinkSection;
  numId: number;
}

/**
 * Reads `/owner/name[/app]/<section>/<numId>[/…]`, as a path or as a full URL
 * on `appOrigin` (links to another Eva deployment are not this app's data).
 * Null for every other link.
 */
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

/**
 * A link to one Eva doc (`/owner/name[/app]/docs/<numId>[/…]`), the only
 * link a chat opens in its Documents tab. Null for every other link.
 */
export function parseEvaDocLink(
  href: string,
  appOrigin: string,
): EvaEntityLink | null {
  const link = parseEvaEntityLink(href, appOrigin);
  return link?.section === "docs" ? link : null;
}

/**
 * A link to one quick task (`/owner/name[/app]/quick-tasks/<numId>[/…]`),
 * which a project chat opens as a task tab when the task is in its project.
 * Null for every other link.
 */
export function parseEvaTaskLink(
  href: string,
  appOrigin: string,
): EvaEntityLink | null {
  const link = parseEvaEntityLink(href, appOrigin);
  return link?.section === "quick-tasks" ? link : null;
}

/**
 * Web path of a project's Eva (coordinator) chat: `<basePath>/projects/<P>/eva`,
 * and `/eva/<panel>` with a side panel tab open (`review/diffs/unified`, …).
 * `/projects/<P>` redirects here.
 */
export function projectEvaPath(basePath: string, projectNumId: number | string, panel?: string): string {
  const path = `${basePath}/projects/${projectNumId}/eva`;
  return panel === undefined ? path : `${path}/${panel}`;
}

/** `projectEvaPath` for a githubRepos row. */
export function projectEvaHref(repo: RepoPathFields, projectNumId: number, panel?: string): string {
  return projectEvaPath(repoBasePath(repo), projectNumId, panel);
}

/** Web path of a project's Details tab: `<basePath>/projects/<P>/details`. */
export function projectDetailsPath(basePath: string, projectNumId: number | string): string {
  return `${basePath}/projects/${projectNumId}/details`;
}

/** Web path of a project's Preview tab: `<basePath>/projects/<P>/preview`. */
export function projectPreviewPath(basePath: string, projectNumId: number | string): string {
  return `${basePath}/projects/${projectNumId}/preview`;
}

/**
 * Web path of one project task: the project page with that task's chat tab
 * open and selected (`<basePath>/projects/<project>/<task>`). `panelTab` names
 * a side panel tab other than the task's default one.
 */
export function projectTaskPath(
  basePath: string,
  projectNumId: number | string,
  taskNumId: number,
  panelTab?: string,
): string {
  const path = `${basePath}/projects/${projectNumId}/${taskNumId}`;
  return panelTab === undefined ? path : `${path}/${panelTab}`;
}

/** `projectTaskPath` for a githubRepos row. */
export function projectTaskHref(repo: RepoPathFields, projectNumId: number, taskNumId: number): string {
  return projectTaskPath(repoBasePath(repo), projectNumId, taskNumId);
}

/** A project task a link names: its project's and its own numId. */
export interface ProjectTaskLink {
  projectNumId: number;
  taskNumId: number;
}

const isDigits = (text: string | null | undefined): text is string => text != null && /^\d+$/.test(text);

/**
 * Reads a project task link: `/…/projects/<project>/<task>[/…]`, or an older
 * link's `/…/projects/<project>/…?task=<task>`. Null for every other link.
 */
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
