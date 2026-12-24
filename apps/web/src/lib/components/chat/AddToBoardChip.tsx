import { BOARD_COPY, type BoardWork } from "@eva/shared/boardAction";
import { IconLayoutKanban } from "@tabler/icons-react";
import { ComposerChip } from "@/lib/components/chat/ComposerChip";
import { useBoardAction, type BoardOwner } from "@/lib/hooks/useBoardAction";

export function AddToBoardChip({ owner, work }: { owner: BoardOwner; work: BoardWork }) {
  const { boardAction, run } = useBoardAction(owner, work);
  if (boardAction !== "add") return null;
  return (
    <ComposerChip onClick={() => void run("add")}>
      <IconLayoutKanban className="size-3.5 shrink-0 text-muted-foreground" />
      {BOARD_COPY.add.label}
    </ComposerChip>
  );
}
