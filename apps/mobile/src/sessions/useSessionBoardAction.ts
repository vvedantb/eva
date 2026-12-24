import { api, type Id } from "@eva/backend";
import {
  SESSION_BOARD_COPY,
  sessionBoardAction,
  type SessionBoardAction,
  type SessionBoardShape,
} from "@eva/shared/sessionBoard";
import { useMutation, useQuery } from "convex/react";
import { moveOnBoard } from "@/work/moveOnBoard";

/** What the viewer may do about a session's place on the Board, and the call that does it. */
export function useSessionBoardAction() {
  const viewerId = useQuery(api.auth.me, {});
  const setOnBoard = useMutation(api.sessions.setOnBoard);

  const runBoardAction = (action: SessionBoardAction, id: Id<"sessions">) =>
    moveOnBoard(action, SESSION_BOARD_COPY, (onBoard) => setOnBoard({ id, onBoard }));

  return {
    boardActionOf: (session: SessionBoardShape) => sessionBoardAction(session, viewerId),
    runBoardAction,
  };
}
