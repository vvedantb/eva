import { useMutation } from "convex/react";
import { api, type Id } from "@eva/backend";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@vvedantb/ui";
import type { PickableTaskStatus } from "@eva/shared";
import {
  statusConfig,
  TASK_STATUSES,
} from "@/lib/components/tasks/TaskStatusBadge";
import { patchQuickTask } from "@/lib/components/quick-tasks/patchQuickTask";
import { withMutationToast } from "@/lib/utils/mutationToast";

/**
 * The statuses for the selected tasks, opened above the bulk bar. The bar's
 * actions only carry a click handler, so the menu hangs from its own anchor.
 */
export function ChangeStatusMenu({
  open,
  onClose,
  selectedTaskIds,
  onSuccess,
}: {
  open: boolean;
  onClose: () => void;
  selectedTaskIds: Set<Id<"sessions">>;
  onSuccess: () => void;
}) {
  const updateStatus = useMutation(
    api.sessions.updateStatus,
  ).withOptimisticUpdate((localStore, args) => {
    patchQuickTask(localStore, args.id, {
      workStatus: args.status,
      updatedAt: Date.now(),
    });
  });

  const changeStatus = (status: PickableTaskStatus) => {
    const count = selectedTaskIds.size;
    withMutationToast(
      Promise.all(
        [...selectedTaskIds].map((id) => updateStatus({ id, status })),
      ),
      `Updated ${count} task${count === 1 ? "" : "s"}`,
      "Couldn't update status",
      "tasks-bulk-status",
    ).then(onSuccess, () => {});
  };

  return (
    <DropdownMenu
      open={open}
      onOpenChange={(next) => {
        if (!next) onClose();
      }}
    >
      <DropdownMenuTrigger asChild>
        <span aria-hidden className="absolute bottom-16 left-1/2" />
      </DropdownMenuTrigger>
      <DropdownMenuContent align="center" side="top">
        {TASK_STATUSES.map((status) => {
          const { icon: Icon, text, label } = statusConfig[status];
          return (
            <DropdownMenuItem key={status} onSelect={() => changeStatus(status)}>
              <Icon size={16} className={text} />
              {label}
            </DropdownMenuItem>
          );
        })}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
