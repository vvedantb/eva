import { Accent } from "../../_components/DeckPrimitives";
import { FeatureRows } from "../_parts/FeatureRows";
import type { Feature } from "../_parts/FeatureRows";

/**
 * Eva repo history: "add teams bot starter" (26 January 2026) and "remove
 * unused mobile, desktop, teams-bot apps" (20 May 2026); the Vercel Connect
 * and Chat SDK research is in an Eva session on 22 September 2026.
 */
export const TEAMS_BOT_ROWS: readonly (readonly Feature[])[] = [
  [
    {
      name: "January: a first bot",
      line: "Ask about a codebase in Teams; it answered from a sandbox",
    },
    {
      name: "May: removed",
      line: "Nobody used it, so it went rather than rot",
    },
  ],
  [
    {
      name: "September: research",
      line: "Vercel Connect for sign-in and webhooks, Chat SDK's Teams adapter",
    },
    {
      name: "The verdict",
      line: "About 3 to 5 days for a first version, for questions to teammates",
    },
  ],
];

export function AnnualTeamsBot() {
  return (
    <FeatureRows
      title={
        <>
          A Teams bot, <Accent>twice</Accent>
        </>
      }
      rows={TEAMS_BOT_ROWS}
      columns={2}
      lesson={
        <>
          Costed <Accent>before</Accent> it gets built
        </>
      }
    />
  );
}
