import type { Doc } from "@eva/backend";
import { SESSION_BOARD_COPY } from "@eva/shared/sessionBoard";
import { IconLayoutKanban } from "@tabler/icons-react";
import { ComposerChip } from "@/lib/components/chat/ComposerChip";
import { useSessionBoardAction } from "@/lib/components/sidebar/useSessionBoardAction";

export function AddToBoardChip({ session }: { session: Doc<"sessions"> }) {
  const { boardAction, run } = useSessionBoardAction(session);
  if (boardAction !== "add") return null;
  return (
    <ComposerChip onClick={() => void run("add")}>
      <IconLayoutKanban className="size-3.5 shrink-0 text-muted-foreground" />
      {SESSION_BOARD_COPY.add.label}
    </ComposerChip>
  );
}
