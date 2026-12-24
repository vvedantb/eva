import { api, type Id } from "@eva/backend";
import {
  BOARD_COPY,
  boardAction,
  type BoardAction,
  type BoardWork,
} from "@eva/shared/boardAction";
import { useQuery } from "convex-helpers/react/cache/hooks";
import { useMutation } from "convex/react";
import { toast } from "@vvedantb/ui";
import { mutationError } from "@/lib/utils/mutationToast";
import { undoToast } from "@/lib/utils/undoToast";

const TOAST_ID = "board-action";

export type BoardOwner =
  | { kind: "session"; id: Id<"sessions"> }
  | { kind: "project"; id: Id<"projects"> };

/** What the viewer may do about a session's or project's place on the Board, and the call that does it. */
export function useBoardAction(owner: BoardOwner, work: BoardWork) {
  const viewerId = useQuery(api.auth.me);
  const managedRepoIds = useQuery(api.sessions.listManagedBoardRepoIds);
  const setSession = useMutation(api.sessions.setOnBoard);
  const setProject = useMutation(api.projects.setOnBoard);

  const run = async (action: BoardAction): Promise<void> => {
    const { success, failure } = BOARD_COPY[action];
    const onBoard = action === "add";
    try {
      if (owner.kind === "session") await setSession({ id: owner.id, onBoard });
      else await setProject({ id: owner.id, onBoard });
    } catch {
      mutationError(failure, TOAST_ID);
      return;
    }
    if (onBoard) toast.success(success, { id: TOAST_ID, action: undefined });
    else undoToast(success, () => void run("add"), { id: TOAST_ID });
  };

  const managesBoard = (managedRepoIds ?? []).some((repoId) => repoId === work.repoId);
  return { boardAction: boardAction(work, { id: viewerId, managesBoard }), run };
}
