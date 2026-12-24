import { api, type Id } from "@eva/backend";
import {
  PROJECT_BOARD_COPY,
  projectBoardAction,
  type ProjectBoardShape,
  type SessionBoardAction,
} from "@eva/shared/sessionBoard";
import { useQuery } from "convex-helpers/react/cache/hooks";
import { useMutation } from "convex/react";
import { runBoardAction } from "@/lib/utils/boardAction";

/** What the viewer may do about the project's place on the Board, and the call that does it. */
export function useProjectBoardAction(project: ProjectBoardShape & { _id: Id<"projects"> }) {
  const viewerId = useQuery(api.auth.me);
  const setOnBoard = useMutation(api.projects.setOnBoard);
  const run = (action: SessionBoardAction) =>
    runBoardAction(action, PROJECT_BOARD_COPY, (onBoard) =>
      setOnBoard({ id: project._id, onBoard }),
    );
  return { boardAction: projectBoardAction(project, viewerId), run };
}
