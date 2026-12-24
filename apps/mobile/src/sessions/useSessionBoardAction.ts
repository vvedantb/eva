import { api, type Id } from "@eva/backend";
import {
  SESSION_BOARD_COPY,
  sessionBoardAction,
  type SessionBoardAction,
  type SessionBoardShape,
} from "@eva/shared/sessionBoard";
import { toast } from "@vvedantb/native-ui/toast";
import { useMutation, useQuery } from "convex/react";

/** What the viewer may do about a session's place on the Board, and the call that does it. */
export function useSessionBoardAction() {
  const viewerId = useQuery(api.auth.me, {});
  const setOnBoard = useMutation(api.sessions.setOnBoard);

  const runBoardAction = async (action: SessionBoardAction, id: Id<"sessions">): Promise<void> => {
    const copy = SESSION_BOARD_COPY[action];
    try {
      await setOnBoard({ id, onBoard: action === "add" });
    } catch {
      toast.error(copy.failure, { id: "session-board" });
      return;
    }
    toast.success(copy.success, {
      id: "session-board",
      action: action === "remove" ? { label: "Undo", onPress: () => void runBoardAction("add", id) } : undefined,
    });
  };

  return {
    boardActionOf: (session: SessionBoardShape) => sessionBoardAction(session, viewerId),
    runBoardAction,
  };
}
