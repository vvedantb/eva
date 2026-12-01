import { Accent } from "../../_components/DeckPrimitives";
import { ProjectRecap } from "./f02-projects";

/**
 * internal/changelog 2026-08.md: Skills Hub (6 August), proof and audit
 * pipelines removed (11 August: 566 proof rows and 139 audits deleted),
 * session modes become skills (23 August); 2026-10.md: repo-owned `.eva/`
 * run config (16 October).
 */
export function AnnualSkillsOverPipelines() {
  return (
    <ProjectRecap
      recap={{
        title: (
          <>
            From pipelines to <Accent>skills</Accent>
          </>
        ),
        labels: ["Before", "After"],
        built: [
          "Proof and audits as built-in pipelines",
          "Edit, plan and design modes picked by hand",
          "Repo setup stored in Eva's settings",
        ],
        changed: [
          "Proof and audits are skills, run when asked",
          "The agent reads a plan or design skill itself",
          "Repos own their setup in .eva/",
        ],
        lesson: (
          <>
            Less platform, <Accent>more agent</Accent>
          </>
        ),
      }}
    />
  );
}
