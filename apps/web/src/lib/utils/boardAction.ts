import type { BoardCopy, SessionBoardAction } from "@eva/shared/sessionBoard";
import { toast } from "@vvedantb/ui";
import { mutationError } from "@/lib/utils/mutationToast";
import { undoToast } from "@/lib/utils/undoToast";

const TOAST_ID = "board-action";

/** Moves work on or off the Board and says so. A removal can be undone. */
export async function runBoardAction(
  action: SessionBoardAction,
  copy: BoardCopy,
  setOnBoard: (onBoard: boolean) => Promise<null>,
): Promise<void> {
  const { success, failure } = copy[action];
  try {
    await setOnBoard(action === "add");
  } catch {
    mutationError(failure, TOAST_ID);
    return;
  }
  if (action === "add") toast.success(success, { id: TOAST_ID, action: undefined });
  else undoToast(success, () => void runBoardAction("add", copy, setOnBoard), { id: TOAST_ID });
}
