import { useNavigate, useRouter } from "@tanstack/react-router";
import { useMutation } from "convex/react";
import { api, type Id } from "@eva/backend";
import { sessionDoneCopy } from "@eva/shared";
import { useState } from "react";
import { mutationError } from "@/lib/utils/mutationToast";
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

export function useMarkSessionDone() {
  const navigate = useNavigate();
  const router = useRouter();
  const markSessionDone = useMutation(api.sessions.markDone);
  const reopenSession = useMutation(api.sessions.reopen);
  const [isMarkingDone, setIsMarkingDone] = useState(false);

  const reopen = async (sessionId: Id<"sessions">): Promise<void> => {
    const copy = sessionDoneCopy(false);
    try {
      await reopenSession({ id: sessionId });
    } catch {
      mutationError(copy.failure, "session-reopen");
    }
  };

  const markDone = async (
    target: MarkDoneTarget,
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
      const { pathname } = router.state.location;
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
