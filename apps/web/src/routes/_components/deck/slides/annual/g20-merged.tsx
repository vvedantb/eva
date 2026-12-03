import { m } from "motion/react";
import {
  Accent,
  Reveal,
  Shell,
  Title,
  useDeckStep,
} from "../../_components/DeckPrimitives";
import { BRAND_GRADIENT, EASE, MaskedText } from "../../_components/motion";

/**
 * Eva production `pullRequests`, read 1 December 2026: merged PRs Eva opened
 * in carepulse-ts, carepulse_v2 and cost-model-ts (the eva repo excluded),
 * bucketed by the month the owning session or task started, not the merge
 * date, which the table does not keep. 235 merged against 108 closed unmerged.
 */
export const MERGED_BY_MONTH: readonly { month: string; merged: number }[] = [
  { month: "Feb", merged: 6 },
  { month: "Mar", merged: 12 },
  { month: "Apr", merged: 4 },
  { month: "May", merged: 14 },
  { month: "Jun", merged: 4 },
  { month: "Jul", merged: 30 },
  { month: "Aug", merged: 21 },
  { month: "Sep", merged: 39 },
  { month: "Oct", merged: 57 },
  { month: "Nov", merged: 48 },
];

const CHART_H = 280;
const PEAK = Math.max(...MERGED_BY_MONTH.map((row) => row.merged));

export function AnnualMerged() {
  const grown = useDeckStep() >= 1;
  return (
    <Shell className="py-12">
      <Reveal>
        <Title size="md">
          Eva&apos;s pull requests, <Accent>merged into our work</Accent>
        </Title>
      </Reveal>

      <div
        className="mt-14 flex items-end gap-5"
        style={{ height: CHART_H + 56 }}
      >
        {MERGED_BY_MONTH.map((row, index) => (
          <div key={row.month} className="flex flex-1 flex-col items-center">
            <m.span
              className="mb-2 text-lg font-semibold tabular-nums text-white/85"
              initial={{ opacity: 0 }}
              animate={{ opacity: grown ? 1 : 0 }}
              transition={{
                duration: 0.4,
                delay: grown ? 0.4 + index * 0.06 : 0,
              }}
            >
              {row.merged}
            </m.span>
            <m.div
              className="w-full origin-bottom rounded-t-lg"
              style={{
                height: (row.merged / PEAK) * CHART_H,
                background: BRAND_GRADIENT,
              }}
              initial={{ scaleY: 0 }}
              animate={{ scaleY: grown ? 1 : 0.04 }}
              transition={{
                duration: 0.9,
                ease: EASE.expo,
                delay: grown ? index * 0.06 : 0,
              }}
            />
            <span className="mt-3 text-base text-white/50">{row.month}</span>
          </div>
        ))}
      </div>

      <p className="mt-10 text-3xl text-white/85">
        <MaskedText step={2} delay={0.1}>
          <Accent>235</Accent> merged into CarePulse and the cost model,{" "}
          <Accent>69%</Accent> of those closed out
        </MaskedText>
      </p>
    </Shell>
  );
}
