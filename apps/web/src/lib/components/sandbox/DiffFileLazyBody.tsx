import { useState, type ReactNode } from "react";
import { useIntersectionObserver } from "usehooks-ts";
import type { DiffView } from "@/lib/search-params";

const LINE_HEIGHT_PX = 22;
const HUNK_SEPARATOR_PX = 32;
const BODY_PADDING_PX = 8;
const LOOKAHEAD = "1000px 0px";

interface DiffFileLazyBodyProps {
  additions: number;
  deletions: number;
  contextLines: number;
  hunkCount: number;
  diffView: DiffView;
  scrollRoot: Element | null;
  eager: boolean;
  children: ReactNode;
}

function estimateHeightPx({
  additions,
  deletions,
  contextLines,
  hunkCount,
  diffView,
}: Pick<
  DiffFileLazyBodyProps,
  "additions" | "deletions" | "contextLines" | "hunkCount" | "diffView"
>): number {
  const changedRows =
    diffView === "split"
      ? Math.max(additions, deletions)
      : additions + deletions;
  return (
    (contextLines + changedRows) * LINE_HEIGHT_PX +
    hunkCount * HUNK_SEPARATOR_PX +
    BODY_PADDING_PX
  );
}

export function DiffFileLazyBody({
  additions,
  deletions,
  contextLines,
  hunkCount,
  diffView,
  scrollRoot,
  eager,
  children,
}: DiffFileLazyBodyProps) {
  const { ref, isIntersecting } = useIntersectionObserver({
    root: scrollRoot,
    rootMargin: LOOKAHEAD,
    freezeOnceVisible: true,
  });
  const [drawn, setDrawn] = useState(false);
  const observeDrawn = (node: HTMLDivElement) => {
    const observer = new ResizeObserver(() => {
      if (node.offsetHeight > 0) setDrawn(true);
    });
    observer.observe(node);
    return () => observer.disconnect();
  };

  return (
    <div
      ref={ref}
      style={
        drawn
          ? undefined
          : {
              minHeight: estimateHeightPx({
                additions,
                deletions,
                contextLines,
                hunkCount,
                diffView,
              }),
            }
      }
    >
      {eager || isIntersecting ? (
        <div ref={drawn ? undefined : observeDrawn}>{children}</div>
      ) : null}
    </div>
  );
}
