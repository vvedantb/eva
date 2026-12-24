import { api, type Id } from "@eva/backend";
import {
  SESSION_BOARD_COPY,
  sessionBoardAction,
  type SessionBoardAction,
  type SessionBoardShape,
} from "@eva/shared/sessionBoard";
import { useQuery } from "convex-helpers/react/cache/hooks";
import { useMutation } from "convex/react";
import { runBoardAction } from "@/lib/utils/boardAction";

/** What the viewer may do about the session's place on the Board, and the call that does it. */
export function useSessionBoardAction(session: SessionBoardShape & { _id: Id<"sessions"> }) {
  const viewerId = useQuery(api.auth.me);
  const setOnBoard = useMutation(api.sessions.setOnBoard);

  const run = (action: SessionBoardAction) =>
    runBoardAction(action, SESSION_BOARD_COPY, (onBoard) =>
      setOnBoard({ id: session._id, onBoard }),
    );

  return { boardAction: sessionBoardAction(session, viewerId), run };
}
