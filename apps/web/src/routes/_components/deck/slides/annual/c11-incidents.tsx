import { Accent } from "../../_components/DeckPrimitives";
import { FeatureRows } from "../_parts/FeatureRows";
import type { Feature } from "../_parts/FeatureRows";

/**
 * internal/changelog: public functions locked down (2 March), tenant
 * boundaries audit (8 August), VM token blocked from secrets (9 November),
 * CI deleted (27 August) and restored after the React #300 outage
 * (11 September), dev VMs stopping prod (13 November), sandbox env allowlist
 * (24 November); internal/retrospective-learning-curves.md (25 July).
 */
export const INCIDENTS: readonly (readonly Feature[])[] = [
  [
    {
      name: "Security holes",
      line: "Signed in was checked; ownership often was not. Now one shared guard",
    },
    {
      name: "CI deleted, prod broke",
      line: "Every session page crashed. CI came back with stricter gates",
    },
  ],
  [
    {
      name: "Hidden limits",
      line: "A silent 300 s ceiling; watchdog kills that were out-of-memory",
    },
    {
      name: "Dev touched prod",
      line: "Dev clean-up stopped prod sandboxes; sandboxes held prod secrets",
    },
  ],
];

export function AnnualIncidents() {
  return (
    <FeatureRows
      title={
        <>
          Incidents, and what they <Accent>taught me</Accent>
        </>
      }
      rows={INCIDENTS}
      columns={2}
      lesson={
        <>
          The error you see is <Accent>rarely the cause</Accent>
        </>
      }
    />
  );
}
