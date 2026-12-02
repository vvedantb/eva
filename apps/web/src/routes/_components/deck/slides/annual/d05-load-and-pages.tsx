import { Reveal, Shell, Title } from "../../_components/DeckPrimitives";
import { DropList } from "./d04-frontend-perf";
import type { Drop } from "./d04-frontend-perf";

/**
 * Sources: internal/changelog/2026-11-30/faster-initial-and-refresh-load.md
 * (local production build, 40 ms latency, 2x CPU throttle, median of 7 runs)
 * and paged-quick-tasks-and-today.md (load test at 100x, 3,000 tasks).
 */
export const DROPS: readonly Drop[] = [
  {
    label: "Refresh, first paint",
    before: 1220,
    beforeText: "1,220",
    after: 208,
    decimals: 0,
    unit: "ms",
  },
  {
    label: "First load, JS and CSS",
    before: 545,
    beforeText: "545",
    after: 448,
    decimals: 0,
    unit: "KB gzip",
  },
  {
    label: "Quick Tasks, first page",
    before: 444,
    beforeText: "444",
    after: 109,
    decimals: 0,
    unit: "ms",
  },
];

export function AnnualLoadAndPages() {
  return (
    <Shell className="py-14">
      <Reveal>
        <Title size="md">Faster to open, faster to list</Title>
      </Reveal>
      <DropList drops={DROPS} />
    </Shell>
  );
}
