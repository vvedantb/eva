import { api, type Id } from "@eva/backend";
import { BOARD_COPY, boardAction, type BoardAction, type BoardWork } from "@eva/shared/boardAction";
import { toast } from "@vvedantb/native-ui/toast";
import { useMutation, useQuery } from "convex/react";

const TOAST_ID = "board-action";

type BoardOwner = { kind: "session"; id: Id<"sessions"> } | { kind: "project"; id: Id<"projects"> };

/** What the viewer may do about a session's or project's place on the Board, and the call that does it. */
export function useBoardAction() {
  const viewerId = useQuery(api.auth.me, {});
  const managedRepoIds = useQuery(api.sessions.listManagedBoardRepoIds, {});
  const setSession = useMutation(api.sessions.setOnBoard);
  const setProject = useMutation(api.projects.setOnBoard);

  const runBoardAction = async (action: BoardAction, owner: BoardOwner): Promise<void> => {
    const { success, failure } = BOARD_COPY[action];
    const onBoard = action === "add";
    try {
      if (owner.kind === "session") await setSession({ id: owner.id, onBoard });
      else await setProject({ id: owner.id, onBoard });
    } catch {
      toast.error(failure, { id: TOAST_ID });
      return;
    }
    toast.success(success, {
      id: TOAST_ID,
      action: onBoard ? undefined : { label: "Undo", onPress: () => void runBoardAction("add", owner) },
    });
  };

  return {
    boardActionOf: (work: BoardWork) => boardAction(work, {
        id: viewerId,
        managesBoard: (managedRepoIds ?? []).some((repoId) => repoId === work.repoId),
      }),
    runBoardAction,
  };
}
