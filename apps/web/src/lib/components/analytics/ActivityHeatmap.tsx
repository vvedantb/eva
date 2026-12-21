import {
  Tooltip,
  TooltipContent,
  TooltipProvider,
  TooltipTrigger,
  ContributionGraph,
  ContributionGraphBlock,
  ContributionGraphCalendar,
  ContributionGraphFooter,
  ContributionGraphLegend,
  useCountUpDisplay,
} from "@vvedantb/ui";
import type { ContributionGraphActivity } from "@vvedantb/ui";
import { IconFlame } from "@tabler/icons-react";
import { Widget } from "@/lib/components/Widget";
import { activityStreaks, heatmapLevels } from "@eva/shared/statsCharts";

interface ActivityHeatmapProps {
  data: Array<{ date: string; count: number }>;
}

function toActivities(data: Array<{ date: string; count: number }>): {
  activities: ContributionGraphActivity[];
  totalCount: number;
} {
  const { days, totalCount } = heatmapLevels(data);
  return { activities: days, totalCount };
}

function formatDate(dateStr: string): string {
  const date = new Date(dateStr + "T00:00:00");
  return date.toLocaleDateString("en-US", {
    month: "short",
    day: "numeric",
    year: "numeric",
  });
}

export function ActivityHeatmap({ data }: ActivityHeatmapProps) {
  const { activities, totalCount } = toActivities(data);
  const { currentStreak, longestStreak } = activityStreaks(data);
  const countedTotal = useCountUpDisplay(totalCount);

  return (
    <Widget
      title="Activity"
      subtitle="Tasks completed over the last year."
    >
      <div className="mb-4 flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <p className="text-3xl font-medium tabular-nums text-foreground">
          {countedTotal}
        </p>
        <div className="flex items-center gap-4">
          {currentStreak > 0 && (
            <div className="flex items-center gap-1.5">
              <IconFlame size={18} className="text-warning" />
              <p className="text-sm font-medium tabular-nums text-foreground">
                {currentStreak} day streak
              </p>
            </div>
          )}
          {longestStreak > currentStreak && (
            <p className="text-xs text-muted-foreground">
              Longest:{" "}
              <span className="font-medium tabular-nums text-foreground">
                {longestStreak}d
              </span>
            </p>
          )}
        </div>
      </div>

      <TooltipProvider delayDuration={0}>
        <ContributionGraph
          data={activities}
          totalCount={totalCount}
          className="w-full max-w-full"
        >
          <ContributionGraphCalendar className="w-full">
            {({ activity, dayIndex, weekIndex }) => (
              <Tooltip>
                <TooltipTrigger asChild>
                  <g>
                    <ContributionGraphBlock
                      activity={activity}
                      dayIndex={dayIndex}
                      weekIndex={weekIndex}
                      className="t-heatmap-cell cursor-pointer"
                      style={{
                        animationDelay: `${Math.min(weekIndex * 20, 200)}ms`,
                      }}
                    />
                  </g>
                </TooltipTrigger>
                <TooltipContent side="top" className="text-xs">
                  <span className="font-medium">
                    {activity.count} {activity.count === 1 ? "task" : "tasks"}
                  </span>{" "}
                  on {formatDate(activity.date)}
                </TooltipContent>
              </Tooltip>
            )}
          </ContributionGraphCalendar>
          <ContributionGraphFooter>
            <ContributionGraphLegend />
          </ContributionGraphFooter>
        </ContributionGraph>
      </TooltipProvider>
    </Widget>
  );
}
