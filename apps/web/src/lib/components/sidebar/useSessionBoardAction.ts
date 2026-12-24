import { api, type Id } from "@eva/backend";
import {
  SESSION_BOARD_COPY,
  sessionBoardAction,
  type SessionBoardAction,
  type SessionBoardShape,
} from "@eva/shared/sessionBoard";
import { useQuery } from "convex-helpers/react/cache/hooks";
import { useMutation } from "convex/react";
import { toast } from "@vvedantb/ui";
import { mutationError } from "@/lib/utils/mutationToast";
import { undoToast } from "@/lib/utils/undoToast";

const TOAST_ID = "session-board";

/** What the viewer may do about the session's place on the Board, and the call that does it. */
export function useSessionBoardAction(session: SessionBoardShape & { _id: Id<"sessions"> }) {
  const viewerId = useQuery(api.auth.me);
  const setOnBoard = useMutation(api.sessions.setOnBoard);

  const run = async (action: SessionBoardAction): Promise<void> => {
    const copy = SESSION_BOARD_COPY[action];
    try {
      await setOnBoard({ id: session._id, onBoard: action === "add" });
    } catch {
      mutationError(copy.failure, TOAST_ID);
      return;
    }
    if (action === "add") toast.success(copy.success, { id: TOAST_ID, action: undefined });
    else undoToast(copy.success, () => void run("add"), { id: TOAST_ID });
  };

  return { boardAction: sessionBoardAction(session, viewerId), run };
}
