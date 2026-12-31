import { useState, type ReactNode } from "react";
import { useAction } from "convex/react";
import { useQuery } from "convex-helpers/react/cache/hooks";
import { api, type Id } from "@eva/backend";
import { readableServerError, taskCanCreatePr } from "@eva/shared";
import { useSimpleViewPart } from "@eva/shared/experimentalFlags";
import { IconGitPullRequest } from "@vvedantb/ui/icons";
import { DropdownMenuItem, DropdownMenuSeparator } from "@vvedantb/ui";
import { catchMutationError } from "@/lib/utils/mutationToast";

/** Create PR for the session menu. */
export function useSessionWorkMenu(sessionId: Id<"sessions">): ReactNode {
  const hideGitDetails = useSimpleViewPart("gitDetails");
  const work = useQuery(api.sessions.getWork, { id: sessionId });
  const runFacts = useQuery(api.sessions.getRunFacts, { sessionId });
  const createTaskPr = useAction(api.taskWorkflowActions.createTaskPr);
  const [isBusy, setIsBusy] = useState(false);

  const canCreatePr =
    !hideGitDetails &&
    work &&
    work.deletedAt === undefined &&
    runFacts &&
    taskCanCreatePr({
      latestPrUrl: work.prUrl,
      hasRuns: runFacts.hasRuns,
      hasActiveRun: runFacts.hasActiveRun,
      controlsComputer: work.controlsComputer,
    });
  if (!canCreatePr) return null;

  const createPr = () => {
    setIsBusy(true);
    void catchMutationError(
      createTaskPr({ sessionId }),
      (error) => readableServerError(error, "Couldn't create the PR"),
      "session-create-pr",
    ).then(
      () => setIsBusy(false),
      () => setIsBusy(false),
    );
  };

  return (
    <>
      <DropdownMenuItem disabled={isBusy} onSelect={createPr}>
        <IconGitPullRequest size={14} />
        Create PR
      </DropdownMenuItem>
      <DropdownMenuSeparator />
    </>
  );
}
