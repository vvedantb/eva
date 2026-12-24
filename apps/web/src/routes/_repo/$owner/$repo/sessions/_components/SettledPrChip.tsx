import type { Doc } from "@eva/backend";
import { DONE_LABELS, settledPrLabel } from "@eva/shared";
import { isStandaloneWorkSession } from "@eva/shared/quickTaskSessionPage";
import { useLocation } from "@tanstack/react-router";
import { Tooltip, TooltipContent, TooltipTrigger } from "@vvedantb/ui";
import { IconCheck } from "@tabler/icons-react";
import { ComposerChip } from "@/lib/components/chat/ComposerChip";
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
        <ComposerChip
          disabled={isMarkingDone}
          onClick={() => {
            void markDone({ session, repo, pathSegment }, pathname);
          }}
        >
          <IconCheck className="size-3.5 shrink-0 text-muted-foreground" />
          {DONE_LABELS.markDone}
        </ComposerChip>
      </TooltipTrigger>
      <TooltipContent>{label}</TooltipContent>
    </Tooltip>
  );
}
