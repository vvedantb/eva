import type { Doc } from "@eva/backend";
import { DONE_LABELS } from "@eva/shared";
import { isStandaloneWorkSession } from "@eva/shared/quickTaskSessionPage";
import { useLocation } from "@tanstack/react-router";
import { IconCheck } from "@tabler/icons-react";
import { ComposerChip } from "@/lib/components/chat/ComposerChip";
import { useRepo } from "@/lib/contexts/RepoContext";
import { entityPathSegment } from "@/lib/numId";
import { useMarkSessionDone } from "@/lib/components/sidebar/useMarkSessionDone";

export function MarkDoneChip({ session }: { session: Doc<"sessions"> }) {
  const { repo } = useRepo();
  const { pathname } = useLocation();
  const { markDone, isMarkingDone } = useMarkSessionDone();
  const pathSegment = entityPathSegment(session);
  if (
    session.archive !== undefined ||
    pathSegment === null ||
    !isStandaloneWorkSession(session)
  ) {
    return null;
  }

  return (
    <ComposerChip
      disabled={isMarkingDone}
      onClick={() => {
        void markDone({ session, repo, pathSegment }, pathname);
      }}
    >
      <IconCheck className="size-3.5 shrink-0 text-muted-foreground" />
      {DONE_LABELS.markDone}
    </ComposerChip>
  );
}
