import { Suspense, use } from "react";
import type { ChartData, ChartOptions } from "chart.js";
import { Widget } from "@/lib/components/Widget";
import dayjs from "@eva/shared/dates";
import { labelFor } from "@eva/shared/usageLogs";
import { cssColor } from "@/lib/utils/cssColor";
import { useChartAnimation } from "./chartMotion";

const lineChartModules = Promise.all([
  import("react-chartjs-2"),
  import("chart.js"),
]).then(([reactChart, chartJs]) => {
  const {
    Chart: ChartJS,
    CategoryScale,
    LinearScale,
    PointElement,
    LineElement,
    Filler,
    Tooltip,
    Legend,
  } = chartJs;
  ChartJS.register(
    CategoryScale,
    LinearScale,
    PointElement,
    LineElement,
    Filler,
    Tooltip,
    Legend,
  );
  return { Line: reactChart.Line };
});

const SERIES_TOKENS = ["chart-2", "chart-3", "chart-4", "chart-5"];
const OTHER_TOKEN = "chart-1";

interface RunsOverTimeChartProps {
  timeline: ReadonlyArray<{
    date: number;
    runsByType: ReadonlyArray<{ entityType: string; count: number }>;
  }>;
}

interface RunSeries {
  label: string;
  token: string;
  data: number[];
}

function runSeries(timeline: RunsOverTimeChartProps["timeline"]): RunSeries[] {
  const totals = new Map<string, number>();
  for (const bucket of timeline) {
    for (const { entityType, count } of bucket.runsByType) {
      totals.set(entityType, (totals.get(entityType) ?? 0) + count);
    }
  }
  const ranked = Array.from(totals.keys()).sort(
    (a, b) => (totals.get(b) ?? 0) - (totals.get(a) ?? 0),
  );
  const named = ranked.slice(0, SERIES_TOKENS.length);
  const countFor = (
    bucket: RunsOverTimeChartProps["timeline"][number],
    match: (entityType: string) => boolean,
  ) =>
    bucket.runsByType.reduce(
      (sum, entry) => (match(entry.entityType) ? sum + entry.count : sum),
      0,
    );
  const series = named.map((entityType, index) => ({
    label: labelFor(entityType),
    token: SERIES_TOKENS[index] ?? OTHER_TOKEN,
    data: timeline.map((bucket) =>
      countFor(bucket, (type) => type === entityType),
    ),
  }));
  if (ranked.length > named.length) {
    series.push({
      label: "Other",
      token: OTHER_TOKEN,
      data: timeline.map((bucket) =>
        countFor(bucket, (type) => !named.includes(type)),
      ),
    });
  }
  return series;
}

function StackedLine({
  chartData,
  options,
}: {
  chartData: ChartData<"line", number[], string>;
  options: ChartOptions<"line">;
}) {
  const { Line } = use(lineChartModules);
  return <Line data={chartData} options={options} />;
}

/** Completed runs per bucket, stacked by run type: the four largest types, then the rest as "Other". */
export function RunsOverTimeChart({ timeline }: RunsOverTimeChartProps) {
  const animation = useChartAnimation();
  const chartData = {
    labels: timeline.map((bucket) => dayjs(bucket.date).format("D MMM")),
    datasets: runSeries(timeline).map((series, index) => ({
      label: series.label,
      data: series.data,
      borderColor: cssColor(series.token),
      backgroundColor: cssColor(series.token, 0.35),
      borderWidth: 1.5,
      pointRadius: 0,
      fill: index === 0 ? "origin" : "-1",
      tension: 0.3,
    })),
  };
  const options: ChartOptions<"line"> = {
    responsive: true,
    maintainAspectRatio: false,
    animation,
    interaction: { mode: "index", intersect: false },
    plugins: { legend: { display: true, position: "bottom" } },
    scales: {
      y: { stacked: true, beginAtZero: true, ticks: { precision: 0 } },
    },
  };

  return (
    <Widget title="Runs over time" subtitle="Completed runs, stacked by type.">
      <div className="h-56 sm:h-72">
        <Suspense fallback={null}>
          <StackedLine chartData={chartData} options={options} />
        </Suspense>
      </div>
    </Widget>
  );
}
