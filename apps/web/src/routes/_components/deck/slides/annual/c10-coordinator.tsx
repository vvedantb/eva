import { Accent } from "../../_components/DeckPrimitives";
import { ProjectRecap } from "./f02-projects";

/**
 * internal/changelog/2026-11.md, 23 to 25 November 2026: projects run by a
 * coordinator chat with parallel child tasks, Triage handed to the
 * coordinator, feedback grouped by area, and the Inbox "Needs you" view.
 */
export function AnnualCoordinator() {
  return (
    <ProjectRecap
      recap={{
        title: (
          <>
            Projects: <Accent>many agents</Accent>, one coordinator
          </>
        ),
        built: [
          "A coordinator chat plans the work and proposes tasks",
          "One Approve starts a batch",
          "Each task gets its own sandbox, branch and PR",
        ],
        changed: [
          "Big work runs in parallel, not one session at a time",
          "Feedback is grouped by area and sent to the right task",
          "The coordinator never edits code",
        ],
        lesson: (
          <>
            You see what is <Accent>launched, running and left</Accent>
          </>
        ),
      }}
    />
  );
}
