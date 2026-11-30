import { useLocation, useMatches, useRouterState } from "@tanstack/react-router";
import { useShortcut } from "@/lib/hotkeys/useShortcut";
import { useUser } from "@clerk/react";
import { useEffect, useState, type ReactNode } from "react";
import { useQuery } from "convex-helpers/react/cache/hooks";
import { api } from "@eva/backend";
import {
  cn,
  AppShell,
  Sidebar as ShellSidebar,
  useMediaQuery,
} from "@vvedantb/ui";
import { RepoRail } from "@/lib/components/sidebar/RepoRail";
import { SidebarMobileHeader } from "@/lib/components/sidebar/_components/SidebarMobileHeader";
import { SidebarPanel } from "@/lib/components/sidebar/_components/SidebarPanel";
import { type ContextSidebarMode } from "@/lib/components/sidebar/contextSidebarModes";
import {
  getInitialContextSidebarMode,
  getSidebarPanelFlags,
  getSidebarPanelKey,
  getSidebarScrollKey,
  parseSidebarRepoRoute,
} from "@/lib/components/sidebar/sidebarPanelState";
import { SIDEBAR_RESIZE } from "@/lib/components/sidebar/shellLayout";
import { useSidebarPeek } from "@/lib/components/sidebar/useSidebarPeek";
import { useSidebarRepoData } from "@/lib/components/sidebar/useSidebarRepoData";
import { useChromeSessionTabsActive } from "@/lib/components/sidebar/session-tabs/useChromeSessionTabs";
import { useSidebar } from "@/lib/contexts/SidebarContext";
import { useSidebarHoverPin } from "@/lib/hooks/useSidebarHoverPin";
import { useThemeContext } from "@/lib/contexts/useThemeContext";
import { usePageTitle } from "@/lib/contexts/PageTitleContext";
import { usePersistedScrollParent } from "@/lib/hooks/usePersistedScrollParent";
import { useSimpleView } from "@/lib/hooks/useSimpleView";

/**
 * The app shell: the package `AppShell` and `Sidebar` parts own the rail width,
 * the panel layout, the resize handle and the mobile drawer. Eva supplies the
 * rail tiles, the panel content and the mobile header content.
 */
export function Sidebar({ children }: { children: ReactNode }) {
  const { pathname: pendingPathname } = useLocation();
  const pathname = useRouterState({
    select: (s) => s.resolvedLocation?.pathname ?? s.location.pathname,
  });
  const railRoute = parseSidebarRepoRoute(pendingPathname);
  const { user } = useUser();
  const {
    collapsed,
    setCollapsed,
    mobileOpen,
    setMobileOpen,
    setSessionsNavMode,
  } = useSidebar();
  const hoverPin = useSidebarHoverPin();
  const { peeking, previewPath, tile, peekProps } = useSidebarPeek();
  const previewing = collapsed && peeking && previewPath !== null;
  const panelPathname = previewing ? previewPath : pathname;
  const { pageTitle } = usePageTitle();
  const routeTitle = useMatches({
    select: (matches) =>
      matches.reduce<string>(
        (deepest, match) => match.staticData.title ?? deepest,
        "",
      ),
  });
  const mobileHeaderTitle = pageTitle || routeTitle;
  const isDesktop = useMediaQuery("(min-width: 768px)");

  const closeMobileSidebar = () => setMobileOpen(false);
  const [prevPathname, setPrevPathname] = useState(pathname);
  if (pathname !== prevPathname) {
    setPrevPathname(pathname);
    if (mobileOpen) setMobileOpen(false);
  }

  useShortcut("toggleSidebar", (e) => {
    e.preventDefault();
    setCollapsed(!collapsed);
  });
  const simpleView = useSimpleView();
  const [modeOverride, setModeOverride] = useState<{
    pathname: string;
    mode: ContextSidebarMode;
  } | null>(null);
  const storedContextSidebarMode =
    modeOverride?.pathname === panelPathname
      ? modeOverride.mode
      : getInitialContextSidebarMode(panelPathname);
  const contextSidebarMode =
    simpleView && storedContextSidebarMode === "reviews"
      ? "main"
      : storedContextSidebarMode;
  const setContextSidebarMode = (mode: ContextSidebarMode) =>
    setModeOverride({ pathname: panelPathname, mode });

  const repos = useQuery(api.githubRepos.list, {});

  const route = parseSidebarRepoRoute(panelPathname);
  const { owner, repoName, appName, isRepoRoute } = route;

  const useChromeSessionTabs = useChromeSessionTabsActive(panelPathname);
  const flags = getSidebarPanelFlags({
    pathname: panelPathname,
    isRepoRoute,
    simpleView,
    useChromeSessionTabs,
    contextSidebarMode,
  });
  const { isGlobalSessionsLanding, isRepoSessionsPath, showSidePanel } = flags;

  useEffect(() => {
    if (previewing) return;
    if (isGlobalSessionsLanding || isRepoSessionsPath) {
      setSessionsNavMode("global");
    }
  }, [isGlobalSessionsLanding, isRepoSessionsPath, previewing, setSessionsNavMode]);

  const { repo, repoLogoUrl } = useSidebarRepoData(
    owner,
    repoName,
    appName,
  );

  const { scrollRef: sidebarScrollRef } = usePersistedScrollParent(
    getSidebarScrollKey(route, contextSidebarMode),
  );

  const { theme, toggleTheme } = useThemeContext();

  const panelKey = getSidebarPanelKey(flags, contextSidebarMode);

  return (
    <AppShell.Root
      variant="rail"
      scroll="document"
      resizable={SIDEBAR_RESIZE}
      panelHidden={collapsed || !showSidePanel}
      className="bg-app-shell"
    >
      <AppShell.SkipLink />
      <ShellSidebar.Root
        isDesktop={isDesktop}
        mobileOpen={mobileOpen}
        onMobileOpenChange={setMobileOpen}
        collapsed={collapsed && !peeking}
        panelHidden={!showSidePanel}
      >
        <SidebarMobileHeader
          title={mobileHeaderTitle}
          theme={theme}
          onToggleTheme={toggleTheme}
        />
        <ShellSidebar.Backdrop />
        <ShellSidebar.Aside
          {...(hoverPin && collapsed ? peekProps : {})}
          className={cn(
            hoverPin && collapsed && "md:transition-none",
            collapsed &&
              peeking &&
              "md:bg-transparent md:[&_.vt-panel-card]:smooth-shadow-ring-xl",
          )}
        >
          <RepoRail
            repos={repos ?? []}
            currentOwner={railRoute.owner}
            currentName={railRoute.repoName}
            currentAppName={railRoute.appName}
            pathname={pendingPathname}
            onNavigate={closeMobileSidebar}
            userName={user?.fullName || user?.firstName || "User"}
            showSearch={railRoute.isRepoRoute}
          />
          {showSidePanel ? (
            <SidebarPanel
              hoverTile={hoverPin && collapsed ? tile : null}
              panelKey={panelKey}
              flags={flags}
              contextSidebarMode={contextSidebarMode}
              setContextSidebarMode={setContextSidebarMode}
              pathname={panelPathname}
              route={route}
              repo={repo}
              repoLogoUrl={repoLogoUrl}
              scrollRef={sidebarScrollRef}
              onNavigate={closeMobileSidebar}
            />
          ) : null}
          <ShellSidebar.ResizeHandle />
        </ShellSidebar.Aside>
      </ShellSidebar.Root>
      <AppShell.Main>
        <AppShell.Content>{children}</AppShell.Content>
      </AppShell.Main>
    </AppShell.Root>
  );
}
