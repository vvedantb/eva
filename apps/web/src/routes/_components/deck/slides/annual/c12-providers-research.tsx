import { Accent } from "../../_components/DeckPrimitives";
import { FeatureRows } from "../_parts/FeatureRows";
import type { Feature } from "../_parts/FeatureRows";

/**
 * internal/sandbox-providers-research.md: prices normalised to 4 vCPU, 8 GB
 * RAM and 10 GB storage, from each provider's published pricing at the time
 * of the research (spring 2026). Vercel bills active CPU only.
 */
export const PROVIDER_ROWS: readonly (readonly Feature[])[] = [
  [
    {
      name: "Daytona",
      line: "About $0.33 an hour, the cheapest; no snapshots of a running box",
    },
    {
      name: "E2B",
      line: "About $0.33 an hour; full snapshots, about 1 s to resume",
    },
  ],
  [
    {
      name: "Modal",
      line: "About $0.76 an hour; snapshots only of the start-up state",
    },
    {
      name: "Vercel Sandbox",
      line: "About $0.68 an hour of active CPU; full snapshots, sub-second",
    },
  ],
];

export function AnnualProvidersResearch() {
  return (
    <FeatureRows
      title={
        <>
          Choosing where <Accent>the work runs</Accent>
        </>
      }
      rows={PROVIDER_ROWS}
      columns={2}
      lesson={
        <>
          Started on the cheapest, moved for{" "}
          <Accent>speed and reliability</Accent>
        </>
      }
    />
  );
}
