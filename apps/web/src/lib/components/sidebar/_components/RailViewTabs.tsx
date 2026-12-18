import { useNavigate } from "@tanstack/react-router";
import { cn, Tabs, TabsList, TabsTrigger } from "@vvedantb/ui";
import {
  RAIL_VIEW_LABELS,
  type RailViewSection,
} from "@eva/shared/railView";
import {
  railViewAt,
  SIDEBAR_RAIL_VIEWS,
} from "@/lib/components/sidebar/railViewPaths";
import { useRailView } from "@/lib/components/sidebar/useRailView";

/**
 * Board (| Timeline on Projects) at the top of a rail section's sidebar.
 * The tab follows the page, with none active on other pages; picking one
 * saves it and opens it.
 */
export function RailViewTabs({
  section,
  pathname,
  onNavigate,
}: {
  section: RailViewSection;
  pathname: string;
  onNavigate?: () => void;
}) {
  const navigate = useNavigate();
  const [, setView] = useRailView(section);
  const views = SIDEBAR_RAIL_VIEWS[section];
  const current = railViewAt(section, pathname);
  return (
    <Tabs
      value={current ?? ""}
      onValueChange={(value) => {
        const picked = views.find((view) => view.view === value);
        if (!picked || picked.view === current) return;
        setView(picked.view);
        void navigate({ to: picked.href });
        onNavigate?.();
      }}
      className="w-full"
    >
      <TabsList
        variant="segmented"
        className={cn(
          "h-8 w-full",
          current === null && "[&_.t-tabs-pill]:hidden",
        )}
      >
        {views.map((view) => (
          <TabsTrigger
            key={view.view}
            value={view.view}
            className="flex-1 px-2.5 py-1 text-xs"
          >
            {RAIL_VIEW_LABELS[view.view]}
          </TabsTrigger>
        ))}
      </TabsList>
    </Tabs>
  );
}
