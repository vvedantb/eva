import { useState } from "react";
import { useAction, useMutation } from "convex/react";
import { useQuery } from "convex-helpers/react/cache/hooks";
import { useQuery as useTanstackQuery } from "@tanstack/react-query";
import { api, type Id } from "@eva/backend";
import {
  CONFLICT_POLL_MS,
  isLivePrState,
  prHasConflicts,
  taskCanResolveConflicts,
} from "@eva/shared";
import { IconHammer } from "@tabler/icons-react";
import { skipConfirmTitle, useRequestConfirm } from "@vvedantb/ui";
import { useOwnerPullRequests } from "@/lib/components/pr-menu/useOwnerPullRequests";
import { ResolveConfirmDialog } from "@/lib/components/tasks/_components/TaskConfirmDialogs";
import { prOverviewQuery } from "@/lib/prReviewQueries";
import { catchMutationError } from "@/lib/utils/mutationToast";
import { ComposerChip } from "./ComposerChip";

/** Shows only while the session's open primary PR conflicts with its base. */
export function ResolveConflictsChip({
  sessionId,
}: {
  sessionId: Id<"sessions">;
}) {
  const work = useQuery(api.sessions.getWork, { id: sessionId });
  const runFacts = useQuery(api.sessions.getRunFacts, { sessionId });
  const prs = useOwnerPullRequests({ kind: "session", sessionId });
  const pr = prs.find((row) => row.primary && isLivePrState(row.state));
  if (
    !work ||
    work.deletedAt !== undefined ||
    !runFacts ||
    !taskCanResolveConflicts(work.workStatus, runFacts.hasActiveRun) ||
    !pr
  ) {
    return null;
  }
  return (
    <ConflictedPrChip
      sessionId={sessionId}
      repoId={pr.repoId}
      prNumber={pr.prNumber}
    />
  );
}

function ConflictedPrChip({
  sessionId,
  repoId,
  prNumber,
}: {
  sessionId: Id<"sessions">;
  repoId: Id<"githubRepos">;
  prNumber: number;
}) {
  const startExecution = useMutation(api.sessions.startExecution);
  const getOverview = useAction(api.github.getPullRequestOverview);
  const { request: requestConfirm } = useRequestConfirm();
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [isBusy, setIsBusy] = useState(false);
  const overview = useTanstackQuery({
    ...prOverviewQuery(getOverview, repoId, prNumber),
    refetchInterval: CONFLICT_POLL_MS,
  });

  if (overview.data === undefined || !prHasConflicts(overview.data)) return null;

  const resolveConflicts = () => {
    setIsBusy(true);
    void catchMutationError(
      startExecution({ id: sessionId, mode: "resolve_conflicts" }),
      "Couldn't start the run",
      "session-resolve-conflicts",
    ).then(
      () => setIsBusy(false),
      () => setIsBusy(false),
    );
  };

  return (
    <>
      <ComposerChip
        disabled={isBusy}
        title={skipConfirmTitle("Resolve Conflicts")}
        onClick={() =>
          requestConfirm(() => setConfirmOpen(true), resolveConflicts)
        }
      >
        <IconHammer className="size-3.5 shrink-0 text-muted-foreground" />
        Resolve conflicts
      </ComposerChip>
      <ResolveConfirmDialog
        open={confirmOpen}
        onOpenChange={setConfirmOpen}
        onConfirm={resolveConflicts}
        isLoading={isBusy}
      />
    </>
  );
}
