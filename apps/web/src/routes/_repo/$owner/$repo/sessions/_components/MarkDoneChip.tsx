import type { Doc } from "@eva/backend";
import { DONE_LABELS } from "@eva/shared";
import { isStandaloneWorkSession } from "@eva/shared/quickTaskSessionPage";
import { useState } from "react";
import { IconCheck } from "@tabler/icons-react";
import { ComposerChip } from "@/lib/components/chat/ComposerChip";
import { useRepo } from "@/lib/contexts/RepoContext";
import { entityPathSegment } from "@/lib/numId";
import {
  MarkDoneDialog,
  type SessionMarkDoneTarget,
} from "@/lib/components/sidebar/MarkDoneDialog";
import { useMarkSessionDone } from "@/lib/components/sidebar/useMarkSessionDone";

export function MarkDoneChip({
  session,
  isExecuting,
}: {
  session: Doc<"sessions">;
  isExecuting: boolean;
}) {
  const { repo } = useRepo();
  const { markDone, isMarkingDone } = useMarkSessionDone();
  const [confirmTarget, setConfirmTarget] =
    useState<SessionMarkDoneTarget | null>(null);
  const pathSegment = entityPathSegment(session);
  if (
    session.archive !== undefined ||
    pathSegment === null ||
    !isStandaloneWorkSession(session)
  ) {
    return null;
  }

  return (
    <>
      <ComposerChip
        disabled={isMarkingDone}
        onClick={() => {
          const target = { session, repo, pathSegment };
          if (isExecuting) setConfirmTarget(target);
          else void markDone(target);
        }}
      >
        <IconCheck className="size-3.5 shrink-0 text-muted-foreground" />
        {DONE_LABELS.markDone}
      </ComposerChip>
      <MarkDoneDialog
        target={confirmTarget}
        onClose={() => setConfirmTarget(null)}
      />
    </>
  );
}
