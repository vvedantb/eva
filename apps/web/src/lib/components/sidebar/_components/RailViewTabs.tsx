import { useNavigate } from "@tanstack/react-router";
import { Tabs, TabsList, TabsTrigger } from "@vvedantb/ui";
import {
  isSectionRailView,
  RAIL_SECTION_VIEWS,
  RAIL_VIEW_LABELS,
  type RailViewSection,
} from "@eva/shared/railView";
import {
  railViewAt,
  railViewHref,
} from "@/lib/components/sidebar/railViewPaths";
import { useRailView } from "@/lib/components/sidebar/useRailView";

/**
 * List | Board (| Timeline on Projects) at the top of a rail section's
 * sidebar. The tab follows the page; picking one saves it and opens it.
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
  const current = railViewAt(section, pathname);
  return (
    <Tabs
      value={current}
      onValueChange={(value) => {
        if (!isSectionRailView(section, value) || value === current) return;
        setView(value);
        void navigate({ to: railViewHref(section, value) });
        onNavigate?.();
      }}
      className="w-full"
    >
      <TabsList variant="segmented" className="h-8 w-full">
        {RAIL_SECTION_VIEWS[section].map((value) => (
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
