import { useSimpleViewPart } from "@eva/shared/experimentalFlags";
import { useChromeSessionTabsActive } from "@/lib/components/sidebar/session-tabs/useChromeSessionTabs";
import { railViewHref } from "@/lib/components/sidebar/railViewPaths";
import { useRailView } from "@/lib/components/sidebar/useRailView";
import { Fragment, useEffect, useRef } from "react";
import { useAction } from "convex/react";
import { useQueryClient } from "@tanstack/react-query";
import { prListQuery } from "@/lib/prReviewQueries";
import { Link } from "@tanstack/react-router";
import { useQuery } from "convex-helpers/react/cache/hooks";
import type { FunctionReturnType } from "convex/server";
import { api } from "@eva/backend";
import { usePerAppRows } from "@eva/shared/appFilter";
import { filterProjectsOwnedBy } from "@eva/shared/projectView";
import { filterSessionsStartedBy } from "@eva/shared";
import { IconSearch } from "@tabler/icons-react";
import {
  cn,
  DropdownMenuItem,
  InboxArrowIcon,
  SearchIcon,
  TerminalIcon,
  Tooltip,
  TooltipContent,
  TooltipTrigger,
  ErrorBoundary,
  CountPop,
  countLabel,
  CORNER_BADGE_CLASS,
  UnreadCornerBadge,
  Sidebar,
} from "@vvedantb/ui";
import { IconEva } from "@vvedantb/ui/brand";
import { RailAppHotkeys } from "@/lib/components/sidebar/RailAppHotkeys";
import { RailAccountMenu } from "@/lib/components/sidebar/RailAccountMenu";
import { RailMentionsHoverCard } from "@/lib/components/sidebar/RailMentionsHoverCard";
import { RailSettingsMenu } from "@/lib/components/sidebar/RailSettingsMenu";
import { ShortcutKbd } from "@/lib/components/ui/Kbd";
import { useProjectsSidebarSettings } from "@/lib/components/sidebar/useProjectsSidebarSettings";
import { useSessionsSidebarSettings } from "@/lib/components/sidebar/useSessionsSidebarSettings";
import { useSidebar } from "@/lib/contexts/SidebarContext";
import { useSearch } from "@/lib/contexts/SearchContext";
import { useThemeMode } from "@/lib/hooks/useThemeMode";
import { UsageLimitsIndicator } from "@/lib/components/usage-limits";
import { isHomePath } from "@/lib/components/sidebar/homePaths";
import { RAIL_SECTION_TILES } from "@/lib/components/sidebar/railSections";
import { useStandupStatuses } from "@eva/shared/standupTimeline";
import {
  isAppSettingsPath,
  railSectionFromPath,
  repoSectionSegment,
} from "@/lib/components/sidebar/sidebarPanelState";

import { appSettingsHref } from "@/lib/utils/repoUrl";
import { useAppFilter } from "@/lib/hooks/useAppFilter";
import { appMatchesLabel, githubRepoPrimaryApp, groupByGithubRepo, type RepoWithLogo } from "@/lib/utils/repoGrouping";

interface RepoRailProps {
  repos: RepoWithLogo[];
  currentOwner: string | null;
  currentName: string | null;
  currentAppName: string | undefined;
  pathname: string;
  onNavigate: () => void;
  showSearch?: boolean;
}

function isRowActive(
  row: RepoWithLogo,
  owner: string | null,
  name: string | null,
  appName: string | undefined,
): boolean {
  if (row.owner !== owner || row.name !== name) return false;
  if (row.rootDirectory) {
    return appName !== undefined && appMatchesLabel(row, appName);
  }
  return appName === undefined;
}

const CUTOUT_COLOR = "var(--segment)";
const INBOX_HAS_SIDEBAR_PANEL = false;

const RAIL_BADGE_LIVE_CLASS = cn(CORNER_BADGE_CLASS, "bg-success text-white");

function InboxNeedsYouBadge() {
  return <UnreadCornerBadge count={useQuery(api.needsYou.list, {})?.length} />;
}

function TodayUnreadBadge() {
  const repos = useQuery(api.githubRepos.list, {});
  const statusOf = useStandupStatuses((repos ?? []).map((repo) => repo._id));
  const unreadApps = (repos ?? []).filter(
    (repo) => (statusOf(repo._id)?.unreadAt ?? null) !== null,
  ).length;
  return <UnreadCornerBadge count={unreadApps} />;
}

type AwakeProjectOwner = FunctionReturnType<
  typeof api.projects.listAwakeProjectOwners
>[number];

function useAwakeProjectCount(): number | undefined {
  const repos = useQuery(api.githubRepos.list, {});
  const awake = usePerAppRows<AwakeProjectOwner>(
    api.projects.listAwakeProjectOwners,
    "awake-project-owners",
    repos?.map((repo) => repo._id),
  );
  const [settings] = useProjectsSidebarSettings();
  const currentUserId = useQuery(api.auth.me, settings.showAll ? "skip" : {});
  const listed = settings.showAll
    ? awake
    : filterProjectsOwnedBy(awake, currentUserId);
  return listed?.length;
}

function useActiveSessionCount(): number | undefined {
  const active = useQuery(api.githubRepos.listActiveSessionStarters);
  const { settings } = useSessionsSidebarSettings();
  const currentUserId = useQuery(api.auth.me, settings.showAll ? "skip" : {});
  const listed = settings.showAll
    ? active
    : filterSessionsStartedBy(active, currentUserId);
  return listed?.length;
}

function AutomationsUnreadBadge() {
  return <UnreadCornerBadge count={useQuery(api.automations.countUnreadAll)} />;
}

function RepoRailLiveData(props: RepoRailProps) {
  const activeSessionCount = useActiveSessionCount();
  const activeProjectCount = useAwakeProjectCount();
  return (
    <RepoRailView
      {...props}
      activeSessionCount={activeSessionCount}
      activeProjectCount={activeProjectCount}
    />
  );
}

export function RepoRail(props: RepoRailProps) {
  const simpleNavigation = useSimpleViewPart("navigation");
  const withoutCounts = (
    <RepoRailView
      {...props}
      activeSessionCount={undefined}
      activeProjectCount={undefined}
    />
  );
  if (simpleNavigation) return withoutCounts;
  return (
    <ErrorBoundary fallback={withoutCounts}>
      <RepoRailLiveData {...props} />
    </ErrorBoundary>
  );
}

interface RepoRailViewProps extends RepoRailProps {
  activeSessionCount: number | undefined;
  activeProjectCount: number | undefined;
}

function RepoRailView({
  repos,
  currentOwner,
  currentName,
  currentAppName,
  pathname,
  onNavigate,
  showSearch,
  activeSessionCount,
  activeProjectCount,
}: RepoRailViewProps) {
  const { setSessionsNavMode } = useSidebar();
  const sessionsUseTabs = useChromeSessionTabsActive("/sessions");
  const [sessionsRailView] = useRailView("sessions");
  const [projectsRailView] = useRailView("projects");
  const { openSearch } = useSearch();
  const { theme, appearance, setTheme } = useThemeMode();
  const simpleNavigation = useSimpleViewPart("navigation");
  const homeActive =
    pathname === "/" || pathname.startsWith("/setup") || isHomePath(pathname);
  const inboxActive = pathname === "/inbox" || pathname.startsWith("/inbox/");
  const pathParts = pathname.split("/").filter(Boolean);
  const onRepoSessionsPath =
    pathParts.includes("sessions") && pathParts[0] !== "sessions";
  const sessionsActive =
    pathname === "/sessions" ||
    pathname.startsWith("/sessions/") ||
    onRepoSessionsPath;
  const railSection = railSectionFromPath(pathname);
  const appSection = repoSectionSegment(pathname);
  const isTileActive = (section: string) =>
    railSection === section ||
    appSection === section ||
    pathname === `/${section}` ||
    pathname.startsWith(`/${section}/`);
  const appFilter = useAppFilter(repos);
  const settingsApp =
    repos.find((row) =>
      isRowActive(row, currentOwner, currentName, currentAppName),
    ) ??
    appFilter.selected ??
    repos[0];
  const queryClient = useQueryClient();
  const listReviews = useAction(api.github.listReviewBatch);
  const intent = useRef<ReturnType<typeof setTimeout> | null>(null);
  const cancelReviewIntent = () => {
    if (intent.current !== null) clearTimeout(intent.current);
    intent.current = null;
  };
  useEffect(() => cancelReviewIntent, [repos, settingsApp]);
  const warmReviews = (all: boolean) => {
    cancelReviewIntent();
    for (const apps of groupByGithubRepo(repos)) {
      if (!all && !apps.some((app) => app._id === settingsApp?._id)) continue;
      const primary = githubRepoPrimaryApp(apps);
      void queryClient.prefetchQuery(prListQuery(listReviews, primary._id, "open"));
    }
  };
  const sessionsLabel = countLabel(activeSessionCount);
  const projectsLabel = countLabel(activeProjectCount);

  const visibleTiles = RAIL_SECTION_TILES.filter(
    (tile) => tile.inSimpleView || !simpleNavigation,
  );
  const renderTile = (tile: (typeof RAIL_SECTION_TILES)[number]) => {
    const active = isTileActive(tile.section);
    const reviews = tile.section === "reviews" && !active;
    const isProjects = tile.section === "projects";
    const isAutomations = tile.section === "automations";
    return (
      <Sidebar.RailItem
        key={tile.section}
        asChild
        label={
          isProjects && projectsLabel
            ? `${tile.label}, ${projectsLabel} active`
            : tile.label
        }
        tooltip={
          isProjects && projectsLabel
            ? `${tile.label} (${projectsLabel})`
            : undefined
        }
        active={active}
        peek={tile.section === "projects"}
      >
        <Link
          to={
            tile.section === "projects"
              ? railViewHref("projects", projectsRailView)
              : `/${tile.section}`
          }
          onPointerEnter={reviews ? (event) => {
            if (event.pointerType !== "mouse") return;
            cancelReviewIntent();
            intent.current = setTimeout(() => warmReviews(false), 150);
          } : undefined}
          onPointerLeave={reviews ? cancelReviewIntent : undefined}
          onPointerDown={reviews ? (event) => {
            if (event.button === 0) warmReviews(true);
          } : undefined}
          onClick={onNavigate}
        >
          <tile.icon
            size={22}
            active={isAutomations ? active : undefined}
            className="shrink-0"
          />
          {tile.section === "today" ? (
            <ErrorBoundary>
              <TodayUnreadBadge />
            </ErrorBoundary>
          ) : isAutomations ? (
            <ErrorBoundary>
              <AutomationsUnreadBadge />
            </ErrorBoundary>
          ) : isProjects ? (
            <CountPop label={projectsLabel} className={RAIL_BADGE_LIVE_CLASS} />
          ) : null}
        </Link>
      </Sidebar.RailItem>
    );
  };
  const sessionsItem = (
    <Sidebar.RailItem
      asChild
      label={
        sessionsLabel ? `Sessions, ${sessionsLabel} active` : "Sessions"
      }
      tooltip={sessionsLabel ? `Sessions (${sessionsLabel})` : "Sessions"}
      active={sessionsActive}
      peek={!sessionsUseTabs}
    >
      <Link
        to={railViewHref("sessions", sessionsRailView)}
        onClick={() => {
          setSessionsNavMode("global");
          onNavigate();
        }}
      >
        <TerminalIcon
          size={22}
          active={sessionsActive}
          cutoutColor={CUTOUT_COLOR}
          className="shrink-0"
        />
        <CountPop
          label={sessionsLabel}
          className={RAIL_BADGE_LIVE_CLASS}
        />
      </Link>
    </Sidebar.RailItem>
  );

  return (
    <Sidebar.Rail data-sidebar-rail="">
      <RailAppHotkeys
        repos={repos}
        pathname={pathname}
        onPick={appFilter.setValue}
        onNavigate={onNavigate}
      />
      <Sidebar.RailHeader>
        <Sidebar.RailGroup>
          <Sidebar.RailItem
            asChild
            label="Eva home"
            tooltip="Home"
            active={homeActive}
          >
            <Link to="/home" onClick={onNavigate}>
              <IconEva size={22} className="shrink-0" />
            </Link>
          </Sidebar.RailItem>
          <RailMentionsHoverCard onNavigate={onNavigate}>
            <Sidebar.RailItem
              asChild
              label="Inbox"
              showTooltip={false}
              active={inboxActive}
              peek={INBOX_HAS_SIDEBAR_PANEL}
            >
              <Link to="/inbox" onClick={onNavigate}>
                <InboxArrowIcon
                  size={22}
                  active={inboxActive}
                  cutoutColor={CUTOUT_COLOR}
                  className="shrink-0"
                />
                <ErrorBoundary>
                  <InboxNeedsYouBadge />
                </ErrorBoundary>
              </Link>
            </Sidebar.RailItem>
          </RailMentionsHoverCard>
          {visibleTiles
            .filter((tile) => tile.group === "catch-up")
            .map((tile) => (
              <Fragment key={tile.section}>{renderTile(tile)}</Fragment>
            ))}
        </Sidebar.RailGroup>
      </Sidebar.RailHeader>
      <Sidebar.RailBody className="scrollbar scroll-fade justify-center-safe max-md:overscroll-y-contain">
        <Sidebar.RailGroup>
          {visibleTiles
            .filter((tile) => tile.group === "main")
            .map((tile) => (
              <Fragment key={tile.section}>
                {renderTile(tile)}
                {tile.section === "projects" ? sessionsItem : null}
              </Fragment>
            ))}
        </Sidebar.RailGroup>
      </Sidebar.RailBody>
      <Sidebar.RailFooter>
        <Sidebar.RailGroup>
          <ErrorBoundary>
            <UsageLimitsIndicator />
          </ErrorBoundary>
          <Tooltip>
            <TooltipTrigger asChild>
              <Sidebar.RailItem
                label="Search"
                showTooltip={false}
                onClick={() => openSearch()}
              >
                <SearchIcon size={22} className="shrink-0" />
              </Sidebar.RailItem>
            </TooltipTrigger>
            <TooltipContent side="right" className="flex items-center gap-2">
              Search
              {simpleNavigation ? null : <ShortcutKbd id="openSearch" />}
            </TooltipContent>
          </Tooltip>
          <RailAccountMenu
            theme={theme === "system" ? appearance : theme}
            onThemeChange={setTheme}
            signOutDescription="You'll need to sign back in to continue."
            itemIconSize={16}
            onNavigate={onNavigate}
          >
            {showSearch ? (
              <DropdownMenuItem onSelect={() => openSearch()}>
                <IconSearch size={16} />
                Search
              </DropdownMenuItem>
            ) : null}
          </RailAccountMenu>
          {simpleNavigation || settingsApp === undefined ? null : (
            <RailSettingsMenu
              href={appSettingsHref(settingsApp)}
              active={isAppSettingsPath(pathname)}
              onNavigate={onNavigate}
            />
          )}
        </Sidebar.RailGroup>
      </Sidebar.RailFooter>
    </Sidebar.Rail>
  );
}
