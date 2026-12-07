import { useNavigate } from "@tanstack/react-router";
import { Tabs, TabsList, TabsTrigger } from "@vvedantb/ui";
import {
  isRailView,
  RAIL_VIEW_LABELS,
  RAIL_VIEWS,
  type RailViewSection,
} from "@eva/shared/railView";
import {
  isRailBoardPath,
  railViewHref,
} from "@/lib/components/sidebar/railViewPaths";
import { useRailView } from "@/lib/components/sidebar/useRailView";

/**
 * List | Board at the top of a rail section's sidebar (Sessions, Projects).
 * The tab follows the page; picking one saves it and opens it.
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
  const current = isRailBoardPath(section, pathname) ? "board" : "list";
  return (
    <Tabs
      value={current}
      onValueChange={(value) => {
        if (!isRailView(value) || value === current) return;
        setView(value);
        void navigate({ to: railViewHref(section, value) });
        onNavigate?.();
      }}
      className="w-full"
    >
      <TabsList variant="segmented" className="h-8 w-full">
        {RAIL_VIEWS.map((value) => (
          <TabsTrigger
            key={value}
            value={value}
            className="flex-1 px-2.5 py-1 text-xs"
          >
            {RAIL_VIEW_LABELS[value]}
          </TabsTrigger>
        ))}
      </TabsList>
    </Tabs>
  );
}
