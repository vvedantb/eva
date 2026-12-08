import type { Doc } from "@eva/backend";
import { DONE_LABELS, settledPrLabel } from "@eva/shared";
import { useLocation } from "@tanstack/react-router";
import { Button } from "@vvedantb/ui";
import { IconCheck } from "@tabler/icons-react";
import { useRepo } from "@/lib/contexts/RepoContext";
import { entityPathSegment } from "@/lib/numId";
import { useMarkSessionDone } from "@/lib/components/sidebar/useMarkSessionDone";

/**
 * Above the composer of a live standalone session whose PRs are all merged
 * or closed: says so, with Mark as Done. The session stays live until
 * someone marks it done; the toast's Undo reopens it.
 */
export function SettledPrBar({ session }: { session: Doc<"sessions"> }) {
  const { repo } = useRepo();
  const { pathname } = useLocation();
  const { markDone, isMarkingDone } = useMarkSessionDone();
  const label = settledPrLabel({
    archived: session.archive !== undefined,
    prState: session.prState,
  });
  const pathSegment = entityPathSegment(session);
  if (
    label === undefined ||
    pathSegment === null ||
    session.owner.kind !== "standalone"
  ) {
    return null;
  }

  return (
    <div className="mb-2 flex flex-wrap items-center gap-2 rounded-surface bg-surface-secondary/30 px-3 py-1.5">
      <span className="min-w-0 flex-1 truncate text-xs text-muted-foreground">
        {label}
      </span>
      <Button
        type="button"
        size="sm"
        variant="ghost"
        className="h-7 shrink-0 gap-1 px-2 text-xs"
        disabled={isMarkingDone}
        onClick={() => {
          void markDone({ session, repo, pathSegment }, pathname);
        }}
      >
        <IconCheck className="size-3.5" />
        {DONE_LABELS.markDone}
      </Button>
    </div>
  );
}
