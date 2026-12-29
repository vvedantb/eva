import { repoDisplayLabel } from "@/lib/utils/repoGrouping";
import { useState } from "react";
import type { Id } from "@eva/backend";
import { toast, useRequestConfirm } from "@vvedantb/ui";
import { ArchiveTaskDialog, useTaskArchive } from "./ArchiveTaskDialog";
import { MoveTaskDialog, useMoveAgentTask } from "./MoveTaskDialog";
import type {
  TaskCardMenuItemsProps,
} from "./TaskCardMenuItems";

type TaskMenuArgs = Omit<
  TaskCardMenuItemsProps,
  "variant" | "onArchive" | "onMove"
> & {
  title: string;
  onRemoved?: () => void;
};

export function useTaskMenu({ onRemoved, ...args }: TaskMenuArgs) {
  const { id, title, apps } = args;
  const movingTo = (targetId: Id<"githubRepos"> | null) => {
    const app = apps?.find((entry) => entry._id === targetId);
    return app ? repoDisplayLabel(app) : "";
  };
  const [showArchiveConfirm, setShowArchiveConfirm] = useState(false);
  const [moveTarget, setMoveTarget] = useState<Id<"githubRepos"> | null>(null);
  const [dialogsUsed, setDialogsUsed] = useState(false);
  const { request: requestConfirm } = useRequestConfirm();
  const { archive } = useTaskArchive();
  const moveTask = useMoveAgentTask();

  const menuProps = {
    ...args,
    onArchive: () =>
      requestConfirm(
        () => {
          setDialogsUsed(true);
          setShowArchiveConfirm(true);
        },
        () => {
          void archive([id]).then((archived) => {
            if (archived && onRemoved) onRemoved();
          });
        },
      ),
    onMove: (targetId: Id<"githubRepos">) =>
      requestConfirm(
        () => {
          setDialogsUsed(true);
          setMoveTarget(targetId);
        },
        () => {
          moveTask({ id, repoId: targetId }).then(onRemoved, (err: unknown) => {
            console.error("Failed to move task:", err);
            toast.error("Could not move the task.");
          });
        },
      ),
  };

  const dialogs = dialogsUsed ? (
    <>
      <ArchiveTaskDialog
        open={showArchiveConfirm}
        onClose={() => setShowArchiveConfirm(false)}
        onDone={onRemoved}
        taskId={id}
        taskTitle={title}
      />
      <MoveTaskDialog
        targetId={moveTarget}
        targetAppName={movingTo(moveTarget)}
        onClose={() => setMoveTarget(null)}
        onDone={onRemoved}
        taskId={id}
        taskTitle={title}
      />
    </>
  ) : null;

  return {
    menuProps,
    dialogs,
    hasDialogOpen: showArchiveConfirm || moveTarget !== null,
  };
}
