import type { RefCallback } from "react";
import { Card, cn, Sidebar } from "@vvedantb/ui";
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
      <Card className="vt-panel-card flex min-h-0 flex-1 flex-col overflow-hidden rounded-[calc(var(--radius-lg)+0.25rem)] bg-sidebar">
        {content}
      </Card>
    </Sidebar.Panel>
  ) : (
    <Sidebar.Panel className="vt-panel bg-sidebar">{content}</Sidebar.Panel>
  );
}
