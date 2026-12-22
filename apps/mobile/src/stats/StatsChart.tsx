import { EVA_THEME } from "@eva/shared/evaTheme";
import { useState } from "react";
import { Text, View } from "react-native";
import Svg, { Line, Path, Rect } from "react-native-svg";
import { useScheme } from "@/ui/theme";

const CHART_HEIGHT = 160;
const AXIS_WIDTH = 36;
const TOP_PAD = 6;

export type ChartSeries = { label: string; color: string; data: ReadonlyArray<number | null> };

/**
 * The phone's chart for the Stats tab, drawn with `react-native-svg`: three y
 * gridlines and the first and last x labels. `line` draws straight segments
 * with a filled area under each series; a null point leaves a gap. `bar` draws
 * one bar per point. `stacked` piles each series on the ones before it, as the
 * web's Chart.js stacked scales.
 */
export function StatsChart({
  variant = "line",
  series,
  labels,
  stacked = false,
  yMax,
  formatY = (value) => String(Math.round(value)),
  legend = false,
}: {
  variant?: "line" | "bar";
  series: ReadonlyArray<ChartSeries>;
  labels: ReadonlyArray<string>;
  stacked?: boolean;
  yMax?: number;
  formatY?: (value: number) => string;
  legend?: boolean;
}) {
  const theme = EVA_THEME[useScheme()];
  const [width, setWidth] = useState(0);
  const count = labels.length;
  const bases = stackBases(series, count, stacked);
  const stackedTops: ReadonlyArray<ReadonlyArray<number | null>> = series.map((entry, index) =>
    stacked ? (bases[index + 1] ?? []) : entry.data,
  );
  const peak = Math.max(1, ...stackedTops.flat().map((value) => value ?? 0));
  const max = yMax ?? niceCeiling(peak);
  const plotWidth = Math.max(0, width - AXIS_WIDTH);
  const slot = count === 0 ? 0 : plotWidth / count;
  const x = (index: number) => AXIS_WIDTH + (count <= 1 ? plotWidth / 2 : (index / (count - 1)) * plotWidth);
  const barWidth = Math.max(1, slot * 0.7);
  const y = (value: number) => TOP_PAD + (1 - value / max) * (CHART_HEIGHT - TOP_PAD);

  return (
    <View className="gap-2">
      <View onLayout={(event) => setWidth(event.nativeEvent.layout.width)} style={{ height: CHART_HEIGHT }}>
        {width > 0 ? (
          <Svg width={width} height={CHART_HEIGHT}>
            {[0, 0.5, 1].map((share) => (
              <Line
                key={share}
                x1={AXIS_WIDTH}
                x2={width}
                y1={y(max * share)}
                y2={y(max * share)}
                stroke={theme.border}
                strokeWidth={1}
              />
            ))}
            {variant === "bar"
              ? series.map((entry, index) => {
                  const top = stackedTops[index] ?? [];
                  const base = stacked ? (bases[index] ?? []) : top.map(() => 0);
                  return top.map((value, point) => {
                    if (value === null || value === (base[point] ?? 0)) return null;
                    const upper = y(value);
                    return (
                      <Rect
                        key={`${entry.label}-${point}`}
                        x={AXIS_WIDTH + point * slot + (slot - barWidth) / 2}
                        y={upper}
                        width={barWidth}
                        height={Math.max(0, y(base[point] ?? 0) - upper)}
                        rx={Math.min(2, barWidth / 2)}
                        fill={entry.color}
                        fillOpacity={0.85}
                      />
                    );
                  });
                })
              : null}
            {variant === "line" && series.map((entry, index) => {
              const top = stackedTops[index] ?? [];
              const base = stacked ? (bases[index] ?? []) : top.map(() => 0);
              return segments(top).map((run) => {
                const line = run.map((point, step) => `${step === 0 ? "M" : "L"}${x(point)},${y(top[point] ?? 0)}`).join("");
                const floor = [...run].reverse().map((point) => `L${x(point)},${y(base[point] ?? 0)}`).join("");
                return (
                  <PathPair
                    key={`${entry.label}-${run[0]}`}
                    area={`${line}${floor}Z`}
                    line={line}
                    color={entry.color}
                    fillOpacity={stacked ? 0.35 : 0.1}
                  />
                );
              });
            })}
          </Svg>
        ) : null}
        {width > 0
          ? [1, 0.5, 0].map((share) => (
              <Text
                key={share}
                className="font-instrument-sans absolute left-0"
                style={{
                  top: y(max * share) - 7,
                  fontSize: 10,
                  lineHeight: 14,
                  color: theme.mutedForeground,
                  fontVariant: ["tabular-nums"],
                }}
              >
                {formatY(max * share)}
              </Text>
            ))
          : null}
      </View>
      <View className="flex-row justify-between" style={{ paddingLeft: AXIS_WIDTH }}>
        <Text className="font-instrument-sans text-xs" style={{ color: theme.mutedForeground }}>
          {labels[0] ?? ""}
        </Text>
        <Text className="font-instrument-sans text-xs" style={{ color: theme.mutedForeground }}>
          {count > 1 ? labels[count - 1] : ""}
        </Text>
      </View>
      {legend ? (
        <View className="flex-row flex-wrap gap-x-3 gap-y-1">
          {series.map((entry) => (
            <View key={entry.label} className="flex-row items-center gap-1.5">
              <View style={{ width: 8, height: 8, borderRadius: 4, backgroundColor: entry.color }} />
              <Text className="font-instrument-sans text-xs" style={{ color: theme.mutedForeground }}>
                {entry.label}
              </Text>
            </View>
          ))}
        </View>
      ) : null}
    </View>
  );
}

function PathPair({ area, line, color, fillOpacity }: { area: string; line: string; color: string; fillOpacity: number }) {
  return (
    <>
      <Path d={area} fill={color} fillOpacity={fillOpacity} />
      <Path d={line} stroke={color} strokeWidth={1.5} fill="none" />
    </>
  );
}

function stackBases(series: ReadonlyArray<ChartSeries>, count: number, stacked: boolean): number[][] {
  const bases: number[][] = [Array.from({ length: count }, () => 0)];
  if (!stacked) return bases;
  for (const entry of series) {
    const previous = bases[bases.length - 1] ?? [];
    bases.push(previous.map((sum, index) => sum + (entry.data[index] ?? 0)));
  }
  return bases;
}

function segments(values: ReadonlyArray<number | null>): number[][] {
  const runs: number[][] = [];
  let current: number[] = [];
  values.forEach((value, index) => {
    if (value === null) {
      if (current.length > 0) runs.push(current);
      current = [];
    } else current.push(index);
  });
  if (current.length > 0) runs.push(current);
  return runs;
}

function niceCeiling(value: number): number {
  const power = 10 ** Math.floor(Math.log10(value));
  const step = [1, 2, 5, 10].find((multiple) => multiple * power >= value) ?? 10;
  return step * power;
}
