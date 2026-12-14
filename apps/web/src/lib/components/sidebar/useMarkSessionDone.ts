import { useNavigate } from "@tanstack/react-router";
import { useMutation } from "convex/react";
import { api, type Id } from "@eva/backend";
import { sessionDoneCopy } from "@eva/shared";
import { useState } from "react";
import { mutationError, mutationSuccess } from "@/lib/utils/mutationToast";
import { undoToast } from "@/lib/utils/undoToast";
import {
  sessionMatchesPath,
  type RepoPathParts,
} from "@/lib/components/sidebar/_utils/repoSessionPaths";

export interface MarkDoneTarget {
  session: { _id: Id<"sessions"> };
  repo: RepoPathParts;
  pathSegment: string;
}

/**
 * Marks the session done with `sessions.markDone`, as the phone does: the
 * sandbox stops and its PRs stay as they are. The toast's Undo reopens it.
 * Then leaves the session route if the user is on it. Shared by the Mark as
 * Done confirm dialogs, the chat's "PR merged" bar and the Alt-click bypass.
 * `reopen` is the menus' Reopen on a done session.
 */
export function useMarkSessionDone() {
  const navigate = useNavigate();
  const markSessionDone = useMutation(api.sessions.markDone);
  const reopenSession = useMutation(api.sessions.reopen);
  const [isMarkingDone, setIsMarkingDone] = useState(false);

  const reopen = async (sessionId: Id<"sessions">): Promise<void> => {
    const copy = sessionDoneCopy(false);
    try {
      await reopenSession({ id: sessionId });
      mutationSuccess(copy.success, "session-reopen");
    } catch {
      mutationError(copy.failure, "session-reopen");
    }
  };

  const markDone = async (
    target: MarkDoneTarget,
    pathname: string,
    onDone?: () => void,
  ): Promise<boolean> => {
    const done = sessionDoneCopy(true);
    setIsMarkingDone(true);
    try {
      await markSessionDone({ id: target.session._id });
      undoToast(
        done.success,
        () => {
          void reopen(target.session._id);
        },
        { id: "session-mark-done" },
      );
      if (sessionMatchesPath(target.repo, target.pathSegment, pathname)) {
        void navigate({ to: "/sessions" });
      }
      if (onDone) onDone();
    } catch {
      mutationError(done.failure, "session-mark-done");
      setIsMarkingDone(false);
      return false;
    }
    setIsMarkingDone(false);
    return true;
  };

  return { markDone, isMarkingDone, reopen };
}
