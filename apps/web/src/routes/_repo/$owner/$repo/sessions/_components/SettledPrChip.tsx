import type { Doc } from "@eva/backend";
import { DONE_LABELS, settledPrLabel } from "@eva/shared";
import { useLocation } from "@tanstack/react-router";
import { Button, Tooltip, TooltipContent, TooltipTrigger } from "@vvedantb/ui";
import { IconCheck } from "@tabler/icons-react";
import { COMPOSER_CHIP_CLASS } from "@/lib/components/chat/composerChip";
import { useRepo } from "@/lib/contexts/RepoContext";
import { entityPathSegment } from "@/lib/numId";
import { useMarkSessionDone } from "@/lib/components/sidebar/useMarkSessionDone";

/**
 * On the composer's chip row of a live standalone session whose PRs are all
 * merged or closed: "Mark as Done", with "PR merged" or "PR closed" as its
 * tooltip. The session stays live until someone marks it done; the toast's
 * Undo reopens it.
 */
export function SettledPrChip({ session }: { session: Doc<"sessions"> }) {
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
    <Tooltip>
      <TooltipTrigger asChild>
        <Button
          type="button"
          variant="ghost"
          className={COMPOSER_CHIP_CLASS}
          disabled={isMarkingDone}
          onClick={() => {
            void markDone({ session, repo, pathSegment }, pathname);
          }}
        >
          <IconCheck className="size-3.5 shrink-0 text-muted-foreground" />
          {DONE_LABELS.markDone}
        </Button>
      </TooltipTrigger>
      <TooltipContent>{label}</TooltipContent>
    </Tooltip>
  );
}
