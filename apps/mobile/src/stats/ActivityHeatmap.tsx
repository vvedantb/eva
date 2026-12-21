import { EVA_THEME } from "@eva/shared/evaTheme";
import { activityStreaks, CHART_SERIES_COLORS, HEATMAP_MAX_LEVEL, heatmapLevels, type HeatmapDay } from "@eva/shared/statsCharts";
import { IconFlame } from "@tabler/icons-react-native";
import { useState } from "react";
import { Text, View } from "react-native";
import Svg, { Rect } from "react-native-svg";
import { useScheme } from "@/ui/theme";

const GAP = 2;
const DAY_MS = 86_400_000;

/**
 * The web's Activity heatmap: tasks completed per day over the last year, one
 * column per week (Sunday on top), shaded by level 0–4 against the busiest
 * day, with the total and the current and longest streaks above it.
 */
export function ActivityHeatmap({ data, now }: { data: ReadonlyArray<HeatmapDay>; now: number }) {
  const theme = EVA_THEME[useScheme()];
  const [width, setWidth] = useState(0);
  const { days, totalCount } = heatmapLevels(data);
  const { currentStreak, longestStreak } = activityStreaks(data, new Date(now));
  const levelByDate = new Map(days.map((day) => [day.date, day.level]));
  const today = new Date(now);
  today.setHours(0, 0, 0, 0);
  const first = new Date(today.getTime() - 364 * DAY_MS);
  first.setDate(first.getDate() - first.getDay());
  const cells: Array<{ week: number; weekday: number; level: number }> = [];
  for (let at = new Date(first), index = 0; at <= today; at.setDate(at.getDate() + 1), index++) {
    cells.push({ week: Math.floor(index / 7), weekday: at.getDay(), level: levelByDate.get(isoDate(at)) ?? 0 });
  }
  const weeks = (cells[cells.length - 1]?.week ?? 0) + 1;
  const cell = width > 0 ? Math.max(2, (width - GAP * (weeks - 1)) / weeks) : 0;
  const height = cell * 7 + GAP * 6;

  return (
    <View className="gap-3">
      <View className="flex-row items-end justify-between gap-3">
        <Text className="font-instrument-sans-medium text-2xl" style={{ color: theme.foreground, fontWeight: "500", fontVariant: ["tabular-nums"] }}>
          {totalCount}
        </Text>
        <View className="flex-row items-center gap-3">
          {currentStreak > 0 ? (
            <View className="flex-row items-center gap-1">
              <IconFlame size={16} color={theme.warning} />
              <Text className="font-instrument-sans-medium text-sm" style={{ color: theme.foreground, fontVariant: ["tabular-nums"] }}>
                {`${currentStreak} day streak`}
              </Text>
            </View>
          ) : null}
          {longestStreak > currentStreak ? (
            <Text className="font-instrument-sans text-xs" style={{ color: theme.mutedForeground, fontVariant: ["tabular-nums"] }}>
              {`Longest: ${longestStreak}d`}
            </Text>
          ) : null}
        </View>
      </View>
      <View onLayout={(event) => setWidth(event.nativeEvent.layout.width)} style={{ height: height || 1 }}>
        {cell > 0 ? (
          <Svg width={width} height={height} accessibilityLabel={`${totalCount} tasks completed in the last year`}>
            {cells.map(({ week, weekday, level }) => (
              <Rect
                key={`${week}-${weekday}`}
                x={week * (cell + GAP)}
                y={weekday * (cell + GAP)}
                width={cell}
                height={cell}
                rx={Math.min(2, cell / 4)}
                fill={level === 0 ? theme.muted : CHART_SERIES_COLORS[0]}
                fillOpacity={level === 0 ? 1 : 0.25 + (0.75 * level) / HEATMAP_MAX_LEVEL}
              />
            ))}
          </Svg>
        ) : null}
      </View>
    </View>
  );
}

function isoDate(date: Date): string {
  return date.toISOString().slice(0, 10);
}
