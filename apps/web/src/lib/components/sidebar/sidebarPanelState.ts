import { REPO_SECTIONS } from "@eva/shared";
import { decodeRepoParam } from "@/lib/utils/repoUrl";
import { railSectionLabel } from "@/lib/components/sidebar/railSections";
import { workViewAt } from "@/lib/components/sidebar/workViewPaths";
import {
  isGlobalSettingsPath,
  isHomePath,
} from "@/lib/components/sidebar/homePaths";

export type RailSection = "documents" | "reviews" | "testing-arena";

const RAIL_SECTIONS: readonly RailSection[] = ["documents", "reviews", "testing-arena"];

function asRailSection(segment: string | undefined): RailSection | null {
  return RAIL_SECTIONS.find((section) => section === segment) ?? null;
}

export function railSectionFromPath(pathname: string): RailSection | null {
  const segments = pathname.split("/").filter(Boolean);
  if (segments.length === 1) return asRailSection(segments[0]);
  return asRailSection(repoSectionSegment(pathname));
}

export function repoSectionSegment(pathname: string): string | undefined {
  const { repoBasePath } = parseSidebarRepoRoute(pathname);
  if (repoBasePath === null) return undefined;
  const baseLength = repoBasePath.split("/").filter(Boolean).length;
  return pathname.split("/").filter(Boolean)[baseLength];
}

export function isAppSettingsPath(pathname: string): boolean {
  return repoSectionSegment(pathname) === "settings";
}

export interface SidebarRepoRoute {
  repoBasePath: string | null;
  owner: string | null;
  repoName: string | null;
  appName: string | undefined;
  isRepoRoute: boolean;
}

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
  "stats",
]);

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

type SettingsPanelKind = "app" | "user";

export interface SidebarPanelFlags {
  railSection: RailSection | null;
  isGlobalSessionsLanding: boolean;
  isRepoSessionsPath: boolean;
  showWorkPanel: boolean;
  showGlobalAutomationsPanel: boolean;
  showHomePanel: boolean;
  settingsPanel: SettingsPanelKind | null;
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

function settingsPanelKind(pathname: string): SettingsPanelKind | null {
  if (isAppSettingsPath(pathname)) return "app";
  if (isGlobalSettingsPanelPath(pathname)) return "user";
  return null;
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
  const isSessionsPath = isGlobalSessionsLanding || isRepoSessionsPath;
  const isProjectsPath =
    isLandingPath(pathname, "/projects") ||
    (isRepoRoute && repoSectionSegment(pathname) === "projects");
  const redirectsToBoard =
    isRepoRoute &&
    [undefined, "quick-tasks"].includes(repoSectionSegment(pathname));
  const showWorkPanel =
    workViewAt(pathname) !== null ||
    redirectsToBoard ||
    isProjectsPath ||
    (isSessionsPath && !useChromeSessionTabs);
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
    showWorkPanel,
    showGlobalAutomationsPanel,
    showHomePanel: isHomePath(pathname),
    settingsPanel: settingsPanelKind(pathname),
  };
}

/** Panels with a pinned "New" button above the scrolling list. */
export type PinnedSection = "work" | "documents" | "automations";

export function pinnedSection(flags: SidebarPanelFlags): PinnedSection | null {
  if (flags.showWorkPanel) return "work";
  if (flags.showGlobalAutomationsPanel) return "automations";
  if (flags.railSection === "documents") return "documents";
  return null;
}

export function getSidebarPanelFlags(
  input: SidebarPanelInput,
): SidebarPanelFlags {
  const globalFlags = getGlobalPanelFlags(input);
  const {
    railSection,
    showWorkPanel,
    showGlobalAutomationsPanel,
    showHomePanel,
    settingsPanel,
  } = globalFlags;
  const isFlatPanel =
    railSection !== null ||
    showWorkPanel ||
    showGlobalAutomationsPanel ||
    showHomePanel ||
    settingsPanel !== null;
  return {
    ...globalFlags,
    showSidePanel: isFlatPanel,
    isFlatPanel,
    isSourceListHeader: isFlatPanel,
  };
}

export function getFlatPanelTitle(flags: SidebarPanelFlags): string {
  if (flags.railSection !== null) return railSectionLabel(flags.railSection);
  return flags.showWorkPanel
    ? "Work"
    : flags.showGlobalAutomationsPanel
      ? "Automations"
      : flags.settingsPanel === "app"
        ? "App settings"
        : flags.settingsPanel === "user"
        ? "Settings"
        : "Home";
}

export function getSidebarPanelKey(flags: SidebarPanelFlags): string {
  if (flags.railSection !== null) return `rail-${flags.railSection}`;
  return flags.showWorkPanel
    ? "work"
    : flags.showGlobalAutomationsPanel
      ? "global-automations"
      : flags.settingsPanel !== null
        ? `settings-${flags.settingsPanel}`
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
