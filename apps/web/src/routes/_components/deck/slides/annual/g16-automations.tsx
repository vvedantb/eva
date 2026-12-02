import { Accent } from "../../_components/DeckPrimitives";
import { ProjectRecap } from "./f02-projects";

/**
 * Eva production `automations` table, read 1 December 2026: the CarePulse
 * schedules from May 2026, Eva's "Add tests for past fix commits" (July) and
 * CarePulse "Merge risk" on pr_opened and pr_updated (27 November 2026).
 */
export function AnnualAutomations() {
  return (
    <ProjectRecap
      recap={{
        title: (
          <>
            Work that <Accent>starts itself</Accent>
          </>
        ),
        labels: ["On a schedule", "On a GitHub event"],
        built: [
          "Dead code clean-up and code structure",
          "Tests for bugs that were already fixed",
          "Critical bugs, security and Sentry issues",
        ],
        changed: [
          "Merge risk on every CarePulse pull request",
          "Checks on each new commit, with the result as a comment",
        ],
        lesson: (
          <>
            From a timetable to <Accent>reacting to events</Accent>
          </>
        ),
      }}
    />
  );
}
