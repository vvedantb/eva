import { api, type Id } from "@eva/backend";
import {
  CONFLICT_POLL_MS,
  isLivePrState,
  prHasConflicts,
  RESOLVE_CONFLICTS_CONFIRM,
  taskCanResolveConflicts,
} from "@eva/shared";
import { useSimpleViewPart } from "@eva/shared/experimentalFlags";
import { ConfirmDialog } from "@vvedantb/native-ui/primitives";
import { toast } from "@vvedantb/native-ui/toast";
import { useAction, useMutation, useQuery } from "convex/react";
import { useEffect, useState, type ReactNode } from "react";

/** Offers a conflict run only while the session's open primary PR conflicts with its base. */
export function useResolveConflicts(sessionId: Id<"sessions"> | undefined): {
  onResolveConflicts: (() => void) | undefined;
  dialog: ReactNode;
} {
  const hideGitDetails = useSimpleViewPart("gitDetails");
  const work = useQuery(api.sessions.getWork, sessionId ? { id: sessionId } : "skip");
  const runFacts = useQuery(api.sessions.getRunFacts, sessionId ? { sessionId } : "skip");
  const prs = useQuery(
    api.pullRequests.listForOwner,
    sessionId && !hideGitDetails ? { owner: { kind: "session", sessionId } } : "skip",
  );
  const startExecution = useMutation(api.sessions.startExecution);
  const getOverview = useAction(api.github.getPullRequestOverview);
  const [conflicted, setConflicted] = useState<string | null>(null);
  const [open, setOpen] = useState(false);

  const eligible =
    !!work && work.deletedAt === undefined && !!runFacts && taskCanResolveConflicts(work.workStatus, runFacts.hasActiveRun);
  const pr = eligible ? prs?.find((row) => row.primary && isLivePrState(row.state)) : undefined;
  const repoId = pr?.repoId;
  const prNumber = pr?.prNumber;
  const key = repoId === undefined ? null : `${repoId}:${prNumber}`;

  useEffect(() => {
    if (repoId === undefined || prNumber === undefined) return;
    let stale = false;
    const read = () => {
      getOverview({ repoId, prNumber }).then(
        (overview) => {
          if (!stale) setConflicted(prHasConflicts(overview) ? `${repoId}:${prNumber}` : null);
        },
        () => undefined,
      );
    };
    read();
    const timer = setInterval(read, CONFLICT_POLL_MS);
    return () => {
      stale = true;
      clearInterval(timer);
    };
  }, [getOverview, repoId, prNumber]);

  return {
    onResolveConflicts: key !== null && conflicted === key ? () => setOpen(true) : undefined,
    dialog: (
      <ConfirmDialog
        open={open}
        onOpenChange={setOpen}
        {...RESOLVE_CONFLICTS_CONFIRM}
        onConfirm={() => {
          if (!sessionId) return;
          startExecution({ id: sessionId, mode: "resolve_conflicts" }).catch(() => toast.error("Couldn't start the run"));
        }}
      />
    ),
  };
}
