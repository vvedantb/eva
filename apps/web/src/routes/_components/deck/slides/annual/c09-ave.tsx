import { Accent } from "../../_components/DeckPrimitives";
import { ProjectRecap } from "./f02-projects";

/**
 * internal/changelog/2026-08.md and 2026-09.md: Ave goes back to supervising
 * (24 August 2026) and becomes a server-side orchestrator with no sandbox
 * (26 September 2026); 2026-11.md: next steps and new-user guide (4 November).
 */
export function AnnualAve() {
  return (
    <ProjectRecap
      recap={{
        title: (
          <>
            Manager Ave: <Accent>one chat</Accent> runs the rest
          </>
        ),
        built: [
          "Starts sessions and quick tasks in any repo",
          "Watches them and passes results between them",
          "Reports back in one chat",
        ],
        changed: [
          "It supervises; it never writes code",
          "Runs on the server, no sandbox, so no stalled turns",
          "Suggests the next step and guides new users",
        ],
        lesson: (
          <>
            Talk to <Accent>one agent</Accent>, not ten tabs
          </>
        ),
      }}
    />
  );
}
