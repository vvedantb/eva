import { Tabs, TabsList, TabsTrigger } from "@vvedantb/ui";

export type StatsView = "impact" | "usage" | "runs";

const VIEWS: ReadonlyArray<{ value: StatsView; label: string }> = [
  { value: "impact", label: "Impact" },
  { value: "usage", label: "Usage" },
  { value: "runs", label: "Runs" },
];

/** The views left to right; gives `TabsTransition` its direction. */
export const STATS_VIEW_ORDER = VIEWS.map((view) => view.value);

function isStatsView(value: string): value is StatsView {
  return VIEWS.some((view) => view.value === value);
}

export function statsViewFromPath(segment: string | undefined): StatsView {
  return VIEWS.find((view) => view.value === segment)?.value ?? "impact";
}

interface StatsViewTabsProps {
  value: StatsView;
  onChange: (value: StatsView) => void;
}

/** Impact / Usage / Runs segmented control for the Stats toolbar. */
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
