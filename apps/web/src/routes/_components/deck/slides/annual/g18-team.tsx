import { Accent } from "../../_components/DeckPrimitives";
import { FeatureRows } from "../_parts/FeatureRows";
import type { Feature } from "../_parts/FeatureRows";

/**
 * Teams and pull requests from Eva production (`teams`, `teamMembers`,
 * `pullRequests`, `agentTasks`), read 1 December 2026: 1,359 merged and 184
 * closed unmerged across four repos, 592 quick tasks done and 344 cancelled; Jev decisions (internal/changelog
 * 2026-09.md, 18 and 22 September); Stats KPIs (21 August, 28 October);
 * Eva Assist (`apps/chrome-extension`, `scripts/intune/README.md`).
 */
export const TEAM_ROWS: readonly (readonly Feature[])[] = [
  [
    { name: "Teams", line: "Members, team env vars, access scoped per team" },
    {
      name: "Eva Assist",
      line: "Pin an issue on a live page; it finds the React component",
    },
  ],
  [
    {
      name: "Jev inside Eva",
      line: "Draft readiness, task tags, findings triage, scope check",
    },
    {
      name: "Stats",
      line: "Merge rate, first-try rate, hours saved, share merged by Eva",
    },
  ],
];

export const EVA_PRS_MERGED = "1,359";
export const EVA_MERGE_RATE = "88%";

export function AnnualTeam() {
  return (
    <FeatureRows
      title={
        <>
          Built for a <Accent>team</Accent>
        </>
      }
      rows={TEAM_ROWS}
      columns={2}
      lesson={
        <>
          <Accent>{EVA_PRS_MERGED}</Accent> Eva pull requests merged,{" "}
          <Accent>{EVA_MERGE_RATE}</Accent> of those closed out
        </>
      }
    />
  );
}
