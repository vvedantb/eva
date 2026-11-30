import { Tabs, TabsList, TabsTrigger } from "@vvedantb/ui";

type LogView = "overview" | "type" | "project";

const VIEWS: ReadonlyArray<{ value: LogView; label: string }> = [
  { value: "overview", label: "Overview" },
  { value: "type", label: "Type" },
  { value: "project", label: "Project" },
];

/** The views left to right; gives `TabsTransition` its direction. */
export const LOG_VIEW_ORDER = VIEWS.map((view) => view.value);

function isLogView(value: string): value is LogView {
  return VIEWS.some((view) => view.value === value);
}

interface LogsViewTabsProps {
  value: LogView;
  onChange: (value: LogView) => void;
}

/** Overview / Type / Project segmented control for the usage toolbar. */
export function LogsViewTabs({ value, onChange }: LogsViewTabsProps) {
  return (
    <Tabs
      value={value}
      onValueChange={(next) => {
        if (isLogView(next)) onChange(next);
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
