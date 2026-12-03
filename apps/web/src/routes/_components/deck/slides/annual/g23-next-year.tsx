import { Accent } from "../../_components/DeckPrimitives";
import { FeatureRows } from "../_parts/FeatureRows";
import type { Feature } from "../_parts/FeatureRows";

/**
 * Personal goals for 2027, shaped by the Arize research asked for in an Eva
 * session on 28 October 2026 (session-level online evals, agent goal
 * completion and session quality judges, and offline evals as CI regression
 * gates) and by the lessons on the "What I'd do differently" slide.
 */
export const GOAL_ROWS: readonly (readonly Feature[])[] = [
  [
    {
      name: "A score on every task",
      line: "Did it reach the goal, and how cleanly",
    },
    {
      name: "Flag chats going badly",
      line: "Low scores and frustration surface first",
    },
    {
      name: "Catch regressions",
      line: "Re-run real tasks when a model or prompt changes",
    },
  ],
  [
    {
      name: "Guards that stop drift",
      line: "Feedback turned into lints and Jev checks",
    },
    {
      name: "Keep codebases clean",
      line: "Clean-up automations back on, flags removed once live",
    },
    {
      name: "Help others work this way",
      line: "The team writing their own skills and automations",
    },
  ],
];

export function AnnualNextYear() {
  return (
    <FeatureRows
      title={
        <>
          Next year, <Accent>for me</Accent>
        </>
      }
      rows={GOAL_ROWS}
      columns={3}
      lesson={
        <>
          From building agents to <Accent>measuring them</Accent>
        </>
      }
    />
  );
}
