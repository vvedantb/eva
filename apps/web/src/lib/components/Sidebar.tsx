import { useFirstReady } from "@/lib/hooks/usePerformance";
import { useSimpleViewPart } from "@eva/shared/experimentalFlags";
import { useLocation, useMatches } from "@tanstack/react-router";
import { useShortcut } from "@/lib/hotkeys/useShortcut";
import { useEffect, useState, type ReactNode } from "react";
import { useQuery } from "convex-helpers/react/cache/hooks";
import { api } from "@eva/backend";
import {
  AppShell,
  Sidebar as ShellSidebar,
  useMediaQuery,
  useSidebarPeek,
} from "@vvedantb/ui";
import { RepoRail } from "@/lib/components/sidebar/RepoRail";
import { SidebarMobileHeader } from "@/lib/components/sidebar/_components/SidebarMobileHeader";
import { SidebarPanel } from "@/lib/components/sidebar/_components/SidebarPanel";
import {
  getSidebarPanelFlags,
  getSidebarPanelKey,
  getSidebarScrollKey,
  parseSidebarRepoRoute,
} from "@/lib/components/sidebar/sidebarPanelState";
import { SIDEBAR_RESIZE } from "@/lib/components/sidebar/shellLayout";
import { useChromeSessionTabsActive } from "@/lib/components/sidebar/session-tabs/useChromeSessionTabs";
import { useSidebar } from "@/lib/contexts/SidebarContext";
import { useThemeContext } from "@/lib/contexts/useThemeContext";
import { usePageTitle } from "@/lib/contexts/PageTitleContext";
import { usePersistedScrollParent } from "@/lib/hooks/usePersistedScrollParent";
import { useRenderedPathname } from "@/lib/hooks/useRenderedPathname";

/**
 * The app shell: the package `AppShell` and `Sidebar` parts own the rail width,
 * the panel layout, the resize handle and the mobile drawer. Eva supplies the
 * rail tiles, the panel content and the mobile header content.
 */
export function Sidebar({ children }: { children: ReactNode }) {
  const { pathname: pendingPathname } = useLocation();
  const pathname = useRenderedPathname();
  const railRoute = parseSidebarRepoRoute(pendingPathname);
  const {
    collapsed,
    setCollapsed,
    mobileOpen,
    setMobileOpen,
    setSessionsNavMode,
  } = useSidebar();
  const peek = useSidebarPeek();
  const { previewPath } = peek;
  const previewing = collapsed && previewPath !== null;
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
  const simpleNavigation = useSimpleViewPart("navigation");

  const repos = useQuery(api.githubRepos.list, {});
  useFirstReady("sidebar", repos !== undefined);

  const route = parseSidebarRepoRoute(panelPathname);
  const { isRepoRoute } = route;

  const useChromeSessionTabs = useChromeSessionTabsActive(panelPathname);
  const flags = getSidebarPanelFlags({
    pathname: panelPathname,
    isRepoRoute,
    simpleNavigation,
    useChromeSessionTabs,
  });
  const { isGlobalSessionsLanding, isRepoSessionsPath, showSidePanel } = flags;

  useEffect(() => {
    if (previewing) return;
    if (isGlobalSessionsLanding || isRepoSessionsPath) {
      setSessionsNavMode("global");
    }
  }, [isGlobalSessionsLanding, isRepoSessionsPath, previewing, setSessionsNavMode]);

  const panelKey = getSidebarPanelKey(flags);
  const { scrollRef: sidebarScrollRef } = usePersistedScrollParent(
    getSidebarScrollKey(route, panelKey),
  );

  const { theme, toggleTheme } = useThemeContext();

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
        collapsed={collapsed}
        onCollapsedChange={setCollapsed}
        peek={peek}
        panelHidden={!showSidePanel}
      >
        <SidebarMobileHeader
          title={mobileHeaderTitle}
          theme={theme}
          onToggleTheme={toggleTheme}
        />
        <ShellSidebar.Backdrop />
        <ShellSidebar.Aside>
          <RepoRail
            repos={repos ?? []}
            currentOwner={railRoute.owner}
            currentName={railRoute.repoName}
            currentAppName={railRoute.appName}
            pathname={pendingPathname}
            onNavigate={closeMobileSidebar}
            showSearch={railRoute.isRepoRoute}
          />
          {showSidePanel ? (
            <SidebarPanel
              panelKey={panelKey}
              flags={flags}
              pathname={panelPathname}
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
