import type { ComponentProps } from "react";
import { WorkerPoolContextProvider } from "@pierre/diffs/react";
import { DiffsPanel } from "@/lib/components/sandbox/DiffsPanel";
import {
  DIFF_HIGHLIGHTER_OPTIONS,
  DIFF_POOL_OPTIONS,
} from "@/lib/components/sandbox/diffWorkerPool";

export default function ReviewDiffTab(props: ComponentProps<typeof DiffsPanel>) {
  return (
    <WorkerPoolContextProvider
      poolOptions={DIFF_POOL_OPTIONS}
      highlighterOptions={DIFF_HIGHLIGHTER_OPTIONS}
    >
      <DiffsPanel {...props} />
    </WorkerPoolContextProvider>
  );
}
