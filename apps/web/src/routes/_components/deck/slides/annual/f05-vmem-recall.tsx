import { Accent } from "../../_components/DeckPrimitives";
import { FeatureRows } from "../_parts/FeatureRows";
import type { Feature } from "../_parts/FeatureRows";

/**
 * github.com/vvedantb/vmem, read 1 December 2026: README (hybrid retrieve,
 * Jev rerank of the top 20, Context Trace) and docs/e2e-ab-eval.md (the on/off
 * agent test: same prompt, independent judge, ContaminationError, six fixtures).
 */
export const RECALL_ROWS: readonly (readonly Feature[])[] = [
  [
    {
      name: "Hybrid search",
      line: "Full text, recency, the graph and vectors, combined",
    },
    {
      name: "Jev reranks the top 20",
      line: "Falls back to the hybrid order if Jev is down",
    },
    {
      name: "Context Trace",
      line: "Every result shows why it scored as it did",
    },
  ],
  [
    {
      name: "Same task, on and off",
      line: "An agent answers with vmem, then without it",
    },
    {
      name: "An independent judge",
      line: "Scores only the answer, with no tools of its own",
    },
    { name: "No cheating", line: "Any other memory tool aborts the trial" },
  ],
];

export function ProjectVmemRecall() {
  return (
    <FeatureRows
      title={
        <>
          How vmem <Accent>recalls</Accent>, and how I tested it
        </>
      }
      rows={RECALL_ROWS}
      columns={3}
      lesson={
        <>
          Judge memory by <Accent>the answer</Accent>, not the search
        </>
      }
    />
  );
}
