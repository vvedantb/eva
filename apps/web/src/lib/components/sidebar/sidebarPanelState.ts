import type { api } from "@eva/backend";
import type { FunctionReturnType } from "convex/server";
import { REPO_SECTIONS } from "@eva/shared";
import { decodeRepoParam } from "@/lib/utils/repoUrl";
import { railSectionLabel } from "@/lib/components/sidebar/railSections";
import { railViewAt } from "@/lib/components/sidebar/railViewPaths";
import {
  isGlobalSettingsPath,
  isHomePath,
} from "@/lib/components/sidebar/homePaths";

export type RailSection = "docs" | "reviews" | "testing-arena";

const RAIL_SECTIONS: readonly RailSection[] = ["docs", "reviews", "testing-arena"];

function asRailSection(segment: string | undefined): RailSection | null {
  return RAIL_SECTIONS.find((section) => section === segment) ?? null;
}

/**
 * The cross-repo rail section a path sits in: its `/docs`-style landing, or
 * that section under any repo or app (either URL form).
 */
export function railSectionFromPath(pathname: string): RailSection | null {
  const segments = pathname.split("/").filter(Boolean);
  if (segments.length === 1) return asRailSection(segments[0]);
  return asRailSection(repoSectionSegment(pathname));
}

/** The section right after an app's base path (`projects`, `docs`, `settings`). */
export function repoSectionSegment(pathname: string): string | undefined {
  const { repoBasePath } = parseSidebarRepoRoute(pathname);
  if (repoBasePath === null) return undefined;
  const baseLength = repoBasePath.split("/").filter(Boolean).length;
  return pathname.split("/").filter(Boolean)[baseLength];
}

/** An app's Settings page (`/owner/repo/settings/...`): the App tab. */
export function isAppSettingsPath(pathname: string): boolean {
  return repoSectionSegment(pathname) === "settings";
}

/** Any Settings page: an app's (App tab) or the user's `/settings/*` (You tab). */
export function isSettingsPath(pathname: string): boolean {
  return isGlobalSettingsPath(pathname) || isAppSettingsPath(pathname);
}

export interface SidebarRepoRoute {
  repoBasePath: string | null;
  owner: string | null;
  repoName: string | null;
  appName: string | undefined;
  isRepoRoute: boolean;
}

/** The repo the sidebar is scoped to, as `githubRepos.getByOwnerAndName` returns it. */
export type RepoDoc = FunctionReturnType<
  typeof api.githubRepos.getByOwnerAndName
>;

const NON_REPO_ROUTE: SidebarRepoRoute = {
  repoBasePath: null,
  owner: null,
  repoName: null,
  appName: undefined,
  isRepoRoute: false,
};

const NON_REPO_ROUTES = new Set([
  "home",
  "sign-in",
  "sign-up",
  "setup",
  "teams",
  "inbox",
  "artifacts",
  "sessions",
  "projects",
  "automations",
  "api",
  "settings",
  "testing",
]);

/** Reads the repo (and optional app) the sidebar is scoped to from the URL. */
export function parseSidebarRepoRoute(pathname: string): SidebarRepoRoute {
  const segments = pathname.split("/").filter(Boolean);
  if (segments.length < 2) {
    return { ...NON_REPO_ROUTE };
  }
  const o = segments[0];
  const n = segments[1];
  if (NON_REPO_ROUTES.has(o)) {
    return { ...NON_REPO_ROUTE };
  }
  if (segments.length >= 3 && !REPO_SECTIONS.has(segments[2])) {
    return {
      repoBasePath: `/${o}/${n}/${segments[2]}`,
      owner: o,
      repoName: n,
      appName: segments[2],
      isRepoRoute: true,
    };
  }
  const decoded = decodeRepoParam(n);
  return {
    repoBasePath: `/${o}/${n}`,
    owner: o,
    repoName: decoded.name,
    appName: decoded.appName,
    isRepoRoute: true,
  };
}

interface SidebarPanelInput {
  pathname: string;
  isRepoRoute: boolean;
  simpleNavigation: boolean;
  useChromeSessionTabs: boolean;
}

export interface SidebarPanelFlags {
  railSection: RailSection | null;
  isGlobalSessionsLanding: boolean;
  isRepoSessionsPath: boolean;
  showGlobalSessionsPanel: boolean;
  showGlobalProjectsPanel: boolean;
  showGlobalAutomationsPanel: boolean;
  showHomePanel: boolean;
  showSettingsPanel: boolean;
  showSidePanel: boolean;
  isFlatPanel: boolean;
  isSourceListHeader: boolean;
}

const isLandingPath = (pathname: string, root: string) =>
  pathname === root || pathname === `${root}/`;

function isGlobalSettingsPanelPath(pathname: string): boolean {
  return (
    isGlobalSettingsPath(pathname) ||
    (import.meta.env.DEV &&
      (pathname === "/testing" || pathname.startsWith("/testing/")))
  );
}

function getGlobalPanelFlags({
  pathname,
  isRepoRoute,
  simpleNavigation,
  useChromeSessionTabs,
}: SidebarPanelInput) {
  const pathParts = pathname.split("/").filter(Boolean);
  const isGlobalSessionsLanding = isLandingPath(pathname, "/sessions");
  const isRepoSessionsPath = isRepoRoute && pathParts.includes("sessions");
  const isSessionsPath =
    isGlobalSessionsLanding ||
    railViewAt("sessions", pathname) !== "list" ||
    isRepoSessionsPath;
  const showGlobalSessionsPanel = isSessionsPath && !useChromeSessionTabs;
  const showGlobalProjectsPanel =
    isLandingPath(pathname, "/projects") ||
    railViewAt("projects", pathname) !== "list" ||
    (isRepoRoute && repoSectionSegment(pathname) === "projects");
  const isRepoAutomationsPath =
    isRepoRoute && pathParts.includes("automations");
  const showGlobalAutomationsPanel =
    !simpleNavigation &&
    (isLandingPath(pathname, "/automations") || isRepoAutomationsPath);
  const pathRailSection = railSectionFromPath(pathname);
  const railSection =
    simpleNavigation && pathRailSection === "reviews" ? null : pathRailSection;
  return {
    railSection,
    isGlobalSessionsLanding,
    isRepoSessionsPath,
    showGlobalSessionsPanel,
    showGlobalProjectsPanel,
    showGlobalAutomationsPanel,
    showHomePanel: isHomePath(pathname),
    showSettingsPanel:
      isGlobalSettingsPanelPath(pathname) || isAppSettingsPath(pathname),
  };
}

/** Which sidebar panel shows for the current route. */
export function getSidebarPanelFlags(
  input: SidebarPanelInput,
): SidebarPanelFlags {
  const globalFlags = getGlobalPanelFlags(input);
  const {
    railSection,
    showGlobalSessionsPanel,
    showGlobalProjectsPanel,
    showGlobalAutomationsPanel,
    showHomePanel,
    showSettingsPanel,
  } = globalFlags;
  const isFlatPanel =
    railSection !== null ||
    showGlobalSessionsPanel ||
    showGlobalProjectsPanel ||
    showGlobalAutomationsPanel ||
    showHomePanel ||
    showSettingsPanel;
  return {
    ...globalFlags,
    showSidePanel: isFlatPanel,
    isFlatPanel,
    isSourceListHeader: isFlatPanel,
  };
}

export function getFlatPanelTitle(flags: SidebarPanelFlags): string {
  if (flags.railSection !== null) return railSectionLabel(flags.railSection);
  return flags.showGlobalSessionsPanel
    ? "Sessions"
    : flags.showGlobalProjectsPanel
      ? "Projects"
      : flags.showGlobalAutomationsPanel
      ? "Automations"
      : flags.showSettingsPanel
        ? "Settings"
        : "Home";
}

/** One key drives the header/nav enter animations and the header-action scope. */
export function getSidebarPanelKey(flags: SidebarPanelFlags): string {
  if (flags.railSection !== null) return `rail-${flags.railSection}`;
  return flags.showGlobalSessionsPanel
    ? "global-sessions"
    : flags.showGlobalProjectsPanel
      ? "global-projects"
      : flags.showGlobalAutomationsPanel
      ? "global-automations"
      : flags.showSettingsPanel
        ? "settings"
        : flags.showHomePanel
          ? "home"
          : "main";
}

export function getSidebarScrollKey(
  { owner, repoName, appName }: SidebarRepoRoute,
  panelKey: string,
): string {
  return owner && repoName
    ? `${owner}/${repoName}${appName ? `/${appName}` : ""}/sidebar/${panelKey}`
    : `sidebar/${panelKey}`;
}
