import { Suspense, use } from "react";
import type { ChartData, ChartOptions } from "chart.js";
import { Widget } from "@/lib/components/Widget";
import { cssColor } from "@/lib/utils/cssColor";
import { useChartAnimation } from "@/lib/components/analytics/chartMotion";
import {
  buildCacheHitSeries,
  formatBucketLabel,
  type CacheChartBucket,
  type UsageBucketSize,
} from "../_utils";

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
  } = chartJs;
  ChartJS.register(
    CategoryScale,
    LinearScale,
    PointElement,
    LineElement,
    Filler,
    Tooltip,
  );
  return { Line: reactChart.Line };
});

function HitRateLine({
  chartData,
  options,
}: {
  chartData: ChartData<"line", Array<number | null>, string>;
  options: ChartOptions<"line">;
}) {
  const { Line } = use(lineChartModules);
  return <Line data={chartData} options={options} />;
}

interface CacheHitChartProps {
  buckets: ReadonlyArray<CacheChartBucket>;
  starts: ReadonlyArray<number>;
  bucket: UsageBucketSize;
}

/** Cache hit rate per bucket across all models: cache-read tokens over all input tokens. A bucket with no runs leaves a gap. */
export function CacheHitChart({ buckets, starts, bucket }: CacheHitChartProps) {
  const animation = useChartAnimation();
  const chartData = {
    labels: starts.map((start) => formatBucketLabel(start, bucket)),
    datasets: [
      {
        label: "Cache hit rate",
        data: buildCacheHitSeries(buckets, starts),
        borderColor: cssColor("chart-2"),
        backgroundColor: cssColor("chart-2", 0.1),
        fill: true,
        tension: 0.4,
      },
    ],
  };
  const options: ChartOptions<"line"> = {
    responsive: true,
    maintainAspectRatio: false,
    animation,
    plugins: {
      legend: { display: false },
      tooltip: {
        callbacks: {
          label: (item) =>
            `${Number(item.raw).toFixed(1)}% of input tokens from cache`,
        },
      },
    },
    scales: {
      y: {
        min: 0,
        max: 100,
        ticks: { stepSize: 25, callback: (value) => `${value}%` },
      },
    },
  };

  return (
    <Widget
      title="Cache hit rate"
      subtitle={
        bucket === "hour"
          ? "Per hour, share of input tokens read from cache."
          : "Per day, share of input tokens read from cache."
      }
    >
      <div className="h-48 sm:h-64">
        <Suspense fallback={null}>
          <HitRateLine chartData={chartData} options={options} />
        </Suspense>
      </div>
    </Widget>
  );
}
