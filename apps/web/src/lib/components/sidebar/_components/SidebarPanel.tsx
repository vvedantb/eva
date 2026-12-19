import { Sidebar } from "@vvedantb/ui";
import { type RefCallback } from "react";
import { OnlineTeamAvatars } from "@/lib/components/sidebar/TeamMembers";
import { SidebarPanelBody } from "@/lib/components/sidebar/_components/SidebarPanelBody";
import { SidebarPanelPinned } from "@/lib/components/sidebar/_components/SidebarPanelPinned";
import { SidebarPanelHeader } from "@/lib/components/sidebar/_components/SidebarPanelHeader";
import { type SidebarPanelFlags } from "@/lib/components/sidebar/sidebarPanelState";

interface SidebarPanelProps {
  panelKey: string;
  flags: SidebarPanelFlags;
  pathname: string;
  scrollRef: RefCallback<HTMLDivElement>;
  onNavigate: () => void;
}

export function SidebarPanel({
  panelKey,
  flags,
  pathname,
  scrollRef,
  onNavigate,
}: SidebarPanelProps) {
  const { showGlobalSessionsPanel, showGlobalAutomationsPanel, railSection } =
    flags;
  const isGroupedPanel =
    showGlobalSessionsPanel ||
    showGlobalAutomationsPanel ||
    railSection !== null;
  return (
    <Sidebar.Panel className="vt-panel max-md:bg-sidebar [&_[data-dock-arrow]]:bg-sidebar [&_[data-sidebar-card]]:bg-sidebar">
      <SidebarPanelHeader panelKey={panelKey} flags={flags} onClose={onNavigate} />
      {showGlobalSessionsPanel || flags.showGlobalProjectsPanel ? (
        <SidebarPanelPinned
          section={showGlobalSessionsPanel ? "sessions" : "projects"}
          pathname={pathname}
          onNavigate={onNavigate}
        />
      ) : null}

      <nav
        ref={scrollRef}
        className="scrollbar scroll-fade-end flex min-h-0 flex-1 flex-col justify-between overflow-y-auto px-2 pb-2 pt-1.5 max-md:overscroll-y-contain"
      >
        <div className={isGroupedPanel ? "space-y-0" : "space-y-4"}>
          <SidebarPanelBody
            panelKey={panelKey}
            flags={flags}
            pathname={pathname}
            onNavigate={onNavigate}
          />
        </div>
      </nav>

      {isGroupedPanel ? (
        <div className="px-6 py-3">
          <OnlineTeamAvatars collapsed={false} />
        </div>
      ) : null}
    </Sidebar.Panel>
  );
}
