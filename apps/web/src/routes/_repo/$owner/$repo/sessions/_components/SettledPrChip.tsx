import type { Doc } from "@eva/backend";
import { DONE_LABELS, settledPrLabel } from "@eva/shared";
import { isStandaloneWorkSession } from "@eva/shared/quickTaskSessionPage";
import { useLocation } from "@tanstack/react-router";
import { Tooltip, TooltipContent, TooltipTrigger } from "@vvedantb/ui";
import { IconCheck } from "@tabler/icons-react";
import { COMPOSER_CHIP_CLASS } from "@/lib/components/chat/composerChip";
import { useRepo } from "@/lib/contexts/RepoContext";
import { entityPathSegment } from "@/lib/numId";
import { useMarkSessionDone } from "@/lib/components/sidebar/useMarkSessionDone";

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
    !isStandaloneWorkSession(session)
  ) {
    return null;
  }

  return (
    <Tooltip>
      <TooltipTrigger asChild>
        {/* design-check-ignore-next-line — a composer-edge pill (COMPOSER_CHIP_CLASS), as BackgroundProcessesChip; Button would force control height and padding */}
        <button
          type="button"
          className={`${COMPOSER_CHIP_CLASS} disabled:pointer-events-none disabled:opacity-50`}
          disabled={isMarkingDone}
          onClick={() => {
            void markDone({ session, repo, pathSegment }, pathname);
          }}
        >
          <IconCheck className="size-3.5 shrink-0 text-muted-foreground" />
          {DONE_LABELS.markDone}
        </button>
      </TooltipTrigger>
      <TooltipContent>{label}</TooltipContent>
    </Tooltip>
  );
}
