import type { BoardCopy, SessionBoardAction } from "@eva/shared/sessionBoard";
import { toast } from "@vvedantb/native-ui/toast";

const TOAST_ID = "board-action";

/** Moves work on or off the Board and says so. A removal can be undone. */
export async function moveOnBoard(
  action: SessionBoardAction,
  copy: BoardCopy,
  setOnBoard: (onBoard: boolean) => Promise<null>,
): Promise<void> {
  const { success, failure } = copy[action];
  try {
    await setOnBoard(action === "add");
  } catch {
    toast.error(failure, { id: TOAST_ID });
    return;
  }
  toast.success(success, {
    id: TOAST_ID,
    action:
      action === "remove"
        ? { label: "Undo", onPress: () => void moveOnBoard("add", copy, setOnBoard) }
        : undefined,
  });
}
