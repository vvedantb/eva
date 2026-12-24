import { api, type Id } from "@eva/backend";
import { BOARD_COPY, type BoardWork } from "@eva/shared/boardAction";
import { IconLayoutKanban } from "@tabler/icons-react-native";
import { PROMPT_INPUT_CHIP, PromptInputChip } from "@vvedantb/native-ui/ai";
import { useQuery } from "convex/react";
import { FOOTER_CHIP, useFooterChipColor } from "@/chat/ComposerFooter";
import { useBoardAction } from "@/work/useBoardAction";

export function AddToBoardChip({
  owner,
  work,
}: {
  owner: { kind: "session"; id: Id<"sessions"> } | { kind: "project"; id: Id<"projects"> };
  work: BoardWork;
}) {
  const color = useFooterChipColor();
  const { boardActionOf, runBoardAction } = useBoardAction();
  if (boardActionOf(work) !== "add") return null;
  return (
    <PromptInputChip
      icon={<IconLayoutKanban size={PROMPT_INPUT_CHIP.iconSize} color={color} />}
      label={BOARD_COPY.add.label}
      chevron={false}
      {...FOOTER_CHIP}
      color={color}
      accessibilityLabel={BOARD_COPY.add.label}
      onPress={() => void runBoardAction("add", owner)}
    />
  );
}

export function ProjectAddToBoardChip({ projectId }: { projectId: Id<"projects"> }) {
  const project = useQuery(api.projects.get, { id: projectId });
  return project ? <AddToBoardChip owner={{ kind: "project", id: projectId }} work={project} /> : null;
}
