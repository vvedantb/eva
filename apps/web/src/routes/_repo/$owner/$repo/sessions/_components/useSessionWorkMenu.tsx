import { useState, type ReactNode } from "react";
import { useAction, useMutation } from "convex/react";
import { useQuery } from "convex-helpers/react/cache/hooks";
import { api, type Id } from "@eva/backend";
import { taskCanCreatePr, taskCanResolveConflicts } from "@eva/shared";
import { useSimpleViewPart } from "@eva/shared/experimentalFlags";
import { IconGitPullRequest, IconHammer } from "@tabler/icons-react";
import {
  ConfirmSkipHint,
  DropdownMenuItem,
  DropdownMenuSeparator,
  skipConfirmTitle,
  useRequestConfirm,
} from "@vvedantb/ui";
import { ResolveConfirmDialog } from "@/lib/components/tasks/_components/TaskConfirmDialogs";
import { catchMutationError, withMutationToast } from "@/lib/utils/mutationToast";

/** Create PR and Resolve Conflicts for the session menu, with the confirm dialog to render beside it. */
export function useSessionWorkMenu(sessionId: Id<"sessions">): {
  items: ReactNode;
  dialog: ReactNode;
} {
  const hideGitDetails = useSimpleViewPart("gitDetails");
  const work = useQuery(api.sessions.getWork, { id: sessionId });
  const runFacts = useQuery(api.sessions.getRunFacts, { sessionId });
  const startExecution = useMutation(api.sessions.startExecution);
  const createTaskPr = useAction(api.taskWorkflowActions.createTaskPr);
  const { request: requestConfirm } = useRequestConfirm();
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [isBusy, setIsBusy] = useState(false);

  const live =
    !hideGitDetails && work && work.deletedAt === undefined && runFacts;
  const canCreatePr =
    live &&
    taskCanCreatePr({
      latestPrUrl: work.prUrl,
      hasRuns: runFacts.hasRuns,
      hasActiveRun: runFacts.hasActiveRun,
    });
  const canResolve =
    live && taskCanResolveConflicts(work.workStatus, runFacts.hasActiveRun);

  const run = (write: Promise<unknown>) => {
    setIsBusy(true);
    void write.then(
      () => setIsBusy(false),
      () => setIsBusy(false),
    );
  };
  const resolveConflicts = () =>
    run(
      catchMutationError(
        startExecution({ id: sessionId, mode: "resolve_conflicts" }),
        "Couldn't start the run",
        "session-resolve-conflicts",
      ),
    );

  return {
    items:
      canCreatePr || canResolve ? (
        <>
          {canResolve ? (
            <DropdownMenuItem
              disabled={isBusy}
              title={skipConfirmTitle("Resolve Conflicts")}
              onSelect={() =>
                requestConfirm(() => setConfirmOpen(true), resolveConflicts)
              }
            >
              <IconHammer size={14} />
              Resolve Conflicts
              <ConfirmSkipHint />
            </DropdownMenuItem>
          ) : null}
          {canCreatePr ? (
            <DropdownMenuItem
              disabled={isBusy}
              onSelect={() =>
                run(
                  withMutationToast(
                    createTaskPr({ sessionId }),
                    "PR created",
                    "Couldn't create the PR",
                    "session-create-pr",
                  ),
                )
              }
            >
              <IconGitPullRequest size={14} />
              Create PR
            </DropdownMenuItem>
          ) : null}
          <DropdownMenuSeparator />
        </>
      ) : null,
    dialog: (
      <ResolveConfirmDialog
        open={confirmOpen}
        onOpenChange={setConfirmOpen}
        onConfirm={resolveConflicts}
        isLoading={isBusy}
      />
    ),
  };
}
