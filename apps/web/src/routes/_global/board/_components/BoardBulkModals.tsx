import type { Id, api } from "@eva/backend";
import type { FunctionReturnType } from "convex/server";
import { GroupTasksModal } from "@/lib/components/quick-tasks/GroupTasksModal";
import { ArchiveTasksModal } from "@/lib/components/quick-tasks/ArchiveTasksModal";
import { AddLabelsModal } from "@/lib/components/quick-tasks/AddLabelsModal";
import { RunTasksModal } from "@/lib/components/quick-tasks/RunTasksModal";
import { ScheduleTasksModal } from "@/lib/components/quick-tasks/ScheduleTasksModal";
import { ChangeStatusMenu } from "./ChangeStatusMenu";
import type { BulkAction } from "./BoardBulkBar";

type Task = FunctionReturnType<typeof api.sessions.listBoardPage>["page"][number];

interface BoardBulkModalsProps {
  activeBulkAction: BulkAction | null;
  onCloseBulkAction: () => void;
  selectedTaskIds: Set<Id<"sessions">>;
  selectedTasks: Task[];
  onSuccess: () => void;
}

export function BoardBulkModals({
  activeBulkAction,
  onCloseBulkAction,
  selectedTaskIds,
  selectedTasks,
  onSuccess,
}: BoardBulkModalsProps) {
  return (
    <>
      <GroupTasksModal
        isOpen={activeBulkAction === "group"}
        onClose={onCloseBulkAction}
        selectedTasks={selectedTasks}
        onSuccess={onSuccess}
      />
      <ArchiveTasksModal
        isOpen={activeBulkAction === "archive"}
        onClose={onCloseBulkAction}
        selectedTaskIds={selectedTaskIds}
        onSuccess={onSuccess}
      />
      <AddLabelsModal
        isOpen={activeBulkAction === "addLabels"}
        onClose={onCloseBulkAction}
        selectedTasks={selectedTasks}
        onSuccess={onSuccess}
      />
      <ChangeStatusMenu
        open={activeBulkAction === "changeStatus"}
        onClose={onCloseBulkAction}
        selectedTaskIds={selectedTaskIds}
        onSuccess={onSuccess}
      />
      <RunTasksModal
        isOpen={activeBulkAction === "run"}
        onClose={onCloseBulkAction}
        selectedTaskIds={selectedTaskIds}
        onSuccess={onSuccess}
      />
      <ScheduleTasksModal
        isOpen={activeBulkAction === "schedule"}
        onClose={onCloseBulkAction}
        selectedTaskIds={selectedTaskIds}
        onSuccess={onSuccess}
      />
    </>
  );
}
