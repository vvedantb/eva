import { useMutation } from "convex/react";
import { api } from "@eva/backend";
import type { Id } from "@eva/backend";
import { useState } from "react";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogFooter,
  Button,
  Spinner,
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@vvedantb/ui";
import { withMutationToast } from "@/lib/utils/mutationToast";
import type { PickableTaskStatus } from "@eva/shared";
import { statusConfig, TASK_STATUSES } from "../tasks/TaskStatusBadge";
import { patchQuickTask } from "@/lib/components/quick-tasks/patchQuickTask";

interface ChangeStatusModalProps {
  isOpen: boolean;
  onClose: () => void;
  selectedTaskIds: Set<Id<"sessions">>;
  onSuccess: () => void;
}

export function ChangeStatusModal({
  isOpen,
  onClose,
  selectedTaskIds,
  onSuccess,
}: ChangeStatusModalProps) {
  const updateStatus = useMutation(
    api.sessions.updateStatus,
  ).withOptimisticUpdate((localStore, args) => {
    patchQuickTask(localStore, args.id, {
      workStatus: args.status,
      updatedAt: Date.now(),
    });
  });
  const [selectedStatus, setSelectedStatus] = useState<PickableTaskStatus | "">("");
  const [isLoading, setIsLoading] = useState(false);

  const count = selectedTaskIds.size;
  const taskIds = [...selectedTaskIds];

  const handleClose = () => {
    setSelectedStatus("");
    onClose();
  };

  const handleChangeStatus = async () => {
    if (!selectedStatus) return;
    setIsLoading(true);
    const successMessage = `Updated ${count} task${count === 1 ? "" : "s"}`;
    try {
      await withMutationToast(
        Promise.all(
          taskIds.map((id) => updateStatus({ id, status: selectedStatus })),
        ),
        successMessage,
        "Couldn't update status",
        "tasks-bulk-status",
      );
      setSelectedStatus("");
      onSuccess();
      onClose();
    } catch {
      setIsLoading(false);
      return;
    }
    setIsLoading(false);
  };

  return (
    <Dialog
      open={isOpen}
      onOpenChange={(v) => {
        if (!v && !isLoading) handleClose();
      }}
    >
      <DialogContent className="max-w-sm">
        <DialogHeader>
          <DialogTitle>
            Change status of {count} task{count === 1 ? "" : "s"}
          </DialogTitle>
          <DialogDescription>
            All selected tasks will be moved to the chosen status.
          </DialogDescription>
        </DialogHeader>
        <Select
          value={selectedStatus}
          onValueChange={(val) => {
            const found = TASK_STATUSES.find((s) => s === val);
            if (found) setSelectedStatus(found);
          }}
        >
          <SelectTrigger>
            <SelectValue placeholder="Select a status" />
          </SelectTrigger>
          <SelectContent>
            {TASK_STATUSES.map((status) => (
              <SelectItem key={status} value={status}>
                {statusConfig[status].label}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        <DialogFooter>
          <Button
            variant="secondary"
            onClick={handleClose}
            disabled={isLoading}
          >
            Cancel
          </Button>
          <Button
            onClick={handleChangeStatus}
            disabled={isLoading || !selectedStatus}
          >
            {isLoading && <Spinner size="sm" />}
            Change Status
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
