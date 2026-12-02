import { Accent } from "../../_components/DeckPrimitives";
import { FeatureRows } from "../_parts/FeatureRows";
import type { Feature } from "../_parts/FeatureRows";

/**
 * Research asked for in Eva sessions and kept in the repo:
 * internal/t3code-ideas.md (September 2026), GitHub Next Chopin (4 September),
 * Agentation (June), Cognition's Agent Memory Repo (5 October), Amp and Capy
 * (September to November), TypeSafe (17 September), Vercel's durable harness,
 * Anthropic Managed Agents and Rivet (October to November), and
 * internal/plans/cancelled/tanstack-ai-evaluation.md.
 */
export const RESEARCH_ROWS: readonly (readonly Feature[])[] = [
  [
    { name: "t3code", line: "Plan mode, harness skills, the secret card" },
    { name: "GitHub Next Chopin", line: "The Log of decisions" },
    { name: "Agentation", line: "Select an element on the preview" },
    { name: "Agent Memory Repo", line: "Agent memory kept in the repo" },
  ],
  [
    {
      name: "Amp and Capy",
      line: "Coordinator projects, recaps, a proactive Eva",
    },
    { name: "TypeSafe", line: "Jev, for calibrated judgements" },
    {
      name: "Agent harnesses",
      line: "Vercel, Anthropic and Rivet vs our turns",
    },
    { name: "TanStack AI", line: "Assessed, written up: not adopting" },
  ],
];

export function AnnualLearningFromOthers() {
  return (
    <FeatureRows
      title={
        <>
          Learning from <Accent>other products</Accent>
        </>
      }
      rows={RESEARCH_ROWS}
      columns={4}
      lesson={
        <>
          Research before building, and <Accent>write down the no</Accent>
        </>
      }
    />
  );
}
