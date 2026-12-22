import { Link } from "@tanstack/react-router";
import { IconLayoutKanban, IconTimeline } from "@tabler/icons-react";
import {
  RAIL_VIEW_LABELS,
  type RailViewSection,
} from "@eva/shared/railView";
import {
  railViewAt,
  SIDEBAR_RAIL_VIEWS,
  type SidebarRailView,
} from "@/lib/components/sidebar/railViewPaths";
import {
  SharedLayoutNav,
  SharedLayoutNavSurface,
  sidebarNavLinkClassCompact,
} from "@/lib/components/sidebar/SharedLayoutNav";
import { useRailView } from "@/lib/components/sidebar/useRailView";

const RAIL_VIEW_ICONS = {
  board: IconLayoutKanban,
  timeline: IconTimeline,
} satisfies Record<SidebarRailView, typeof IconLayoutKanban>;

/**
 * Board (and Timeline on Projects) as stacked nav rows at the top of a rail
 * section's sidebar, like Home's. The row of the open page is active; picking
 * one saves it as the rail's view and opens it.
 */
export function RailViewNav({
  section,
  pathname,
  onNavigate,
}: {
  section: RailViewSection;
  pathname: string;
  onNavigate?: () => void;
}) {
  const [, setView] = useRailView(section);
  const current = railViewAt(section, pathname);
  return (
    <SharedLayoutNav layoutId={`${section}-view-nav`} className="space-y-1">
      {SIDEBAR_RAIL_VIEWS[section].map(({ view, href }) => {
        const Icon = RAIL_VIEW_ICONS[view];
        const isActive = view === current;
        return (
          <SharedLayoutNavSurface key={view} itemId={view} isActive={isActive}>
            <Link
              to={href}
              onClick={() => {
                setView(view);
                onNavigate?.();
              }}
              className={sidebarNavLinkClassCompact(isActive)}
            >
              <Icon size={14} />
              <span>{RAIL_VIEW_LABELS[view]}</span>
            </Link>
          </SharedLayoutNavSurface>
        );
      })}
    </SharedLayoutNav>
  );
}
