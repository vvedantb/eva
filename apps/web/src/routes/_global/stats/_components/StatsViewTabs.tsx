import { Tabs, TabsList, TabsTrigger } from "@vvedantb/ui";
import type { StatsView } from "@/lib/search-params";

const VIEWS: ReadonlyArray<{ value: StatsView; label: string }> = [
  { value: "impact", label: "Impact" },
  { value: "usage", label: "Usage" },
  { value: "type", label: "By type" },
  { value: "project", label: "By project" },
];

/** The views left to right; gives `TabsTransition` its direction. */
export const STATS_VIEW_ORDER = VIEWS.map((view) => view.value);

function isStatsView(value: string): value is StatsView {
  return VIEWS.some((view) => view.value === value);
}

interface StatsViewTabsProps {
  value: StatsView;
  onChange: (value: StatsView) => void;
}

/** Impact / Usage / By type / By project segmented control for the Stats toolbar. */
export function StatsViewTabs({ value, onChange }: StatsViewTabsProps) {
  return (
    <Tabs
      value={value}
      onValueChange={(next) => {
        if (isStatsView(next)) onChange(next);
      }}
    >
      <TabsList variant="segmented" className="h-8">
        {VIEWS.map((view) => (
          <TabsTrigger
            key={view.value}
            value={view.value}
            className="px-3 text-xs"
          >
            {view.label}
          </TabsTrigger>
        ))}
      </TabsList>
    </Tabs>
  );
}
