import { Accent } from "../../_components/DeckPrimitives";
import { FeatureRows } from "../_parts/FeatureRows";
import type { Feature } from "../_parts/FeatureRows";

/**
 * Drawn from the incidents and lessons earlier in the deck: CI deleted then
 * restored (August and September 2026), the security audit (August), the
 * copied chat engines merged into one (November), the move off Daytona (July)
 * and the Teams bot removed as unused (May).
 */
export const DIFFERENTLY_ROWS: readonly (readonly Feature[])[] = [
  [
    {
      name: "Keep CI, even when it slows merges",
      line: "Deleting it let one bad merge crash every session page",
    },
    {
      name: "Check ownership from day one",
      line: "Signed in is not the same as allowed",
    },
  ],
  [
    {
      name: "Plan before copying",
      line: "Three copies of the chat engine meant weeks of clean-up",
    },
    {
      name: "Pick infrastructure for reliability",
      line: "The cheapest sandbox cost us months of crashes",
    },
  ],
];

export function AnnualDifferently() {
  return (
    <FeatureRows
      title={
        <>
          What I&apos;d do <Accent>differently</Accent>
        </>
      }
      rows={DIFFERENTLY_ROWS}
      columns={2}
      lesson={
        <>
          Building fast is cheap; <Accent>cleaning up after it is not</Accent>
        </>
      }
    />
  );
}
