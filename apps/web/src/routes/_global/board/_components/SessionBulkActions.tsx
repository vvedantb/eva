import { useState } from "react";
import type { Id } from "@eva/backend";
import type { QuickTaskPageRow as Task } from "@eva/shared/quickTaskColumns";
import { useTaskArchive } from "@/lib/components/quick-tasks/_components/ArchiveTaskDialog";
import { useBulkRunTasks } from "@/lib/components/quick-tasks/RunTasksModal";
import type { ListSelection } from "@/lib/components/quick-tasks/useListSelection";
import { mutationError, mutationSuccess } from "@/lib/utils/mutationToast";
import { BoardBulkBar, type BulkAction } from "./BoardBulkBar";
import { BoardBulkModals } from "./BoardBulkModals";

/** The bulk bar for selected sessions. It works inside one app, so it needs an `AppRepoScope`. */
export function SessionBulkActions({
  selection,
  visibleTasks,
}: {
  selection: ListSelection<Id<"sessions">>;
  visibleTasks: Task[];
}) {
  const [activeBulkAction, setActiveBulkAction] = useState<BulkAction | null>(
    null,
  );
  const { archive: archiveTasks } = useTaskArchive();
  const runSelected = useBulkRunTasks();
  const { selectedIds } = selection;
  const exitSelectMode = () => {
    selection.exit();
    setActiveBulkAction(null);
  };
  return (
    <>
      <BoardBulkBar
        isSelecting={selection.isSelecting}
        selectedCount={selectedIds.size}
        totalCount={visibleTasks.length}
        onExitSelect={exitSelectMode}
        onSelectAll={() =>
          selection.selectAll(visibleTasks.map((task) => task._id))
        }
        onClearSelection={selection.clear}
        activeBulkAction={activeBulkAction}
        onSetBulkAction={setActiveBulkAction}
        onSkipConfirm={{
          archive: () => {
            void archiveTasks([...selectedIds]).then((archived) => {
              if (archived) exitSelectMode();
            });
          },
          run: () => {
            void runSelected(selectedIds).then(({ startedCount, count }) => {
              if (startedCount === count) {
                mutationSuccess(
                  `Started ${count} task${count === 1 ? "" : "s"}`,
                  "tasks-bulk-run",
                );
                exitSelectMode();
                return;
              }
              mutationError(
                startedCount === 0
                  ? "Couldn't start tasks"
                  : `Started ${startedCount} of ${count} tasks. ${count - startedCount} failed to start.`,
                "tasks-bulk-run",
              );
            });
          },
        }}
      />
      <BoardBulkModals
        activeBulkAction={activeBulkAction}
        onCloseBulkAction={() => setActiveBulkAction(null)}
        selectedTaskIds={selectedIds}
        selectedTasks={visibleTasks.filter((task) => selectedIds.has(task._id))}
        onSuccess={exitSelectMode}
      />
    </>
  );
}
