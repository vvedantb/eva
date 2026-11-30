import { Card, cn, DockArrow, Sidebar, useDockArrow } from "@vvedantb/ui";
import { useRef, type ReactNode, type RefCallback } from "react";
import { useSidebarHoverPin } from "@/lib/hooks/useSidebarHoverPin";
import { OnlineTeamAvatars } from "@/lib/components/sidebar/TeamMembers";
import { ContextSidebarHeaderActionProvider } from "@/lib/components/sidebar/ContextSidebarHeaderAction";
import { SidebarPanelBody } from "@/lib/components/sidebar/_components/SidebarPanelBody";
import { SidebarPanelHeader } from "@/lib/components/sidebar/_components/SidebarPanelHeader";
import { type ContextSidebarMode } from "@/lib/components/sidebar/contextSidebarModes";
import {
  type SidebarPanelFlags,
  type SidebarRepoRoute,
  type RepoDoc,
} from "@/lib/components/sidebar/sidebarPanelState";

interface SidebarPanelProps {
  panelKey: string;
  flags: SidebarPanelFlags;
  contextSidebarMode: ContextSidebarMode;
  setContextSidebarMode: (mode: ContextSidebarMode) => void;
  pathname: string;
  route: SidebarRepoRoute;
  repo: RepoDoc | null | undefined;
  repoLogoUrl: string | null | undefined;
  scrollRef: RefCallback<HTMLDivElement>;
  onNavigate: () => void;
  /** The hovered rail tile while the unpinned panel is open; else the active tile is used. */
  hoverTile: HTMLElement | null;
}

/**
 * The rail's active tile: the link the rail marks `data-active`, or, while the
 * rail has not caught up with a navigation, the link whose page contains
 * `pathname` (longest match).
 */
function activeRailTile(pathname: string): HTMLElement | null {
  const marked = document.querySelector<HTMLElement>("[data-sidebar-rail] a[data-active]");
  if (marked) return marked;
  let best: HTMLAnchorElement | null = null;
  for (const link of document.querySelectorAll<HTMLAnchorElement>("[data-sidebar-rail] a[href]")) {
    const path = link.pathname;
    const contains = pathname === path || pathname.startsWith(`${path}/`);
    if (contains && (best === null || path.length > best.pathname.length)) best = link;
  }
  return best;
}

/** The rail, so a change in its size (tiles loading) moves the arrow. */
function railOf(): HTMLElement | null {
  return document.querySelector<HTMLElement>("[data-sidebar-rail]");
}

/**
 * Secondary sidebar column next to the rail: header, nav list, footer. The
 * package `Sidebar.Panel` owns the layout and hides it when collapsed on desktop.
 */
export function SidebarPanel({
  panelKey,
  flags,
  contextSidebarMode,
  setContextSidebarMode,
  pathname,
  route,
  repo,
  repoLogoUrl,
  scrollRef,
  onNavigate,
  hoverTile,
}: SidebarPanelProps) {
  const { repoBasePath, repoName, appName, isRepoRoute } = route;
  const { showGlobalSessionsPanel, showGlobalAutomationsPanel } = flags;
  const floating = useSidebarHoverPin();
  const content = (
      <ContextSidebarHeaderActionProvider key={panelKey}>
        {(headerAction) => (
          <>
            <SidebarPanelHeader
              panelKey={panelKey}
              flags={flags}
              contextSidebarMode={contextSidebarMode}
              headerAction={headerAction}
              repo={repo}
              repoName={repoName}
              appName={appName}
              repoLogoUrl={repoLogoUrl}
              onClose={onNavigate}
              onBackToMain={() => setContextSidebarMode("main")}
            />

            <nav
              ref={scrollRef}
              className={cn(
                "scrollbar scroll-fade flex min-h-0 flex-1 flex-col justify-between overflow-y-auto px-2 max-md:overscroll-y-contain",
                flags.isSourceListHeader ? "pb-2 pt-1.5" : "py-2",
              )}
            >
              <div
                className={
                  showGlobalSessionsPanel || showGlobalAutomationsPanel
                    ? "space-y-0"
                    : "space-y-4"
                }
              >
                <SidebarPanelBody
                  panelKey={panelKey}
                  flags={flags}
                  contextSidebarMode={contextSidebarMode}
                  pathname={pathname}
                  repo={repo}
                  repoBasePath={repoBasePath}
                  onNavigate={onNavigate}
                  setContextSidebarMode={setContextSidebarMode}
                />
              </div>
            </nav>

            {showGlobalSessionsPanel ||
            showGlobalAutomationsPanel ||
            (isRepoRoute && repoBasePath) ? (
              <div className="px-6 py-3">
                <OnlineTeamAvatars collapsed={false} />
              </div>
            ) : null}
          </>
        )}
      </ContextSidebarHeaderActionProvider>
  );
  return floating ? (
    <Sidebar.Panel className="vt-panel my-3 mr-2 h-auto overflow-visible bg-transparent">
      <FloatingCard hoverTile={hoverTile} pathname={pathname}>
        {content}
      </FloatingCard>
    </Sidebar.Panel>
  ) : (
    <Sidebar.Panel className="vt-panel bg-sidebar">{content}</Sidebar.Panel>
  );
}

/**
 * The floating panel card (pin flag on) and the dock arrow that points from it
 * at its rail tile. Its own component so `useDockArrow` mounts with the card,
 * after the flag has loaded.
 */
function FloatingCard({
  hoverTile,
  pathname,
  children,
}: {
  hoverTile: HTMLElement | null;
  pathname: string;
  children: ReactNode;
}) {
  const frameRef = useRef<HTMLDivElement>(null);
  const cardRef = useRef<HTMLDivElement>(null);
  const arrowRef = useRef<HTMLDivElement>(null);
  useDockArrow({
    frameRef,
    cardRef,
    arrowRef,
    edge: "left",
    tile: () => hoverTile ?? activeRailTile(pathname),
    watch: railOf,
  });
  return (
    <div ref={frameRef} className="relative flex min-h-0 flex-1 flex-col">
      <DockArrow ref={arrowRef} edge="left" hairline className="z-10 bg-sidebar" />
      <Card
        ref={cardRef}
        className="vt-panel-card flex min-h-0 flex-1 flex-col overflow-hidden rounded-[calc(var(--radius-lg)+0.25rem)] bg-sidebar"
      >
        {children}
      </Card>
    </div>
  );
}
