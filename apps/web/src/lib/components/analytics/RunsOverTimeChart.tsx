import { Suspense, use } from "react";
import type { ChartData, ChartOptions } from "chart.js";
import { Widget } from "@/lib/components/Widget";
import dayjs from "@eva/shared/dates";
import {
  runTypeSeries,
  type RunTimelineBucket,
} from "@eva/shared/statsCharts";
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

interface RunsOverTimeChartProps {
  timeline: ReadonlyArray<RunTimelineBucket>;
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
    datasets: runTypeSeries(timeline).map((series, index) => {
      const token =
        series.colorIndex === null
          ? "chart-1"
          : `chart-${series.colorIndex + 2}`;
      return {
        label: series.label,
        data: series.data,
        borderColor: cssColor(token),
        backgroundColor: cssColor(token, 0.35),
        borderWidth: 1.5,
        pointRadius: 0,
        fill: index === 0 ? "origin" : "-1",
        tension: 0.3,
      };
    }),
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
