import { useMutation } from "convex/react";
import { api, type Id } from "@eva/backend";
import { FieldPopover } from "@/lib/components/FieldPopover";
import { patchQuickTask } from "@/lib/components/quick-tasks/patchQuickTask";
import { mutationSuccess } from "@/lib/utils/mutationToast";

/**
 * Adds labels to the selected tasks from above the bulk bar. The bar's actions
 * only carry a click handler, so the popover hangs from its own anchor.
 */
export function AddLabelsPopover({
  open,
  onClose,
  selectedTasks,
  onSuccess,
}: {
  open: boolean;
  onClose: () => void;
  selectedTasks: { _id: Id<"sessions">; tags?: string[] }[];
  onSuccess: () => void;
}) {
  const updateTask = useMutation(api.sessions.updateWork).withOptimisticUpdate(
    (localStore, args) => {
      if (args.tags === undefined) return;
      patchQuickTask(localStore, args.id, { tags: args.tags });
    },
  );

  const addLabels = async (input: string) => {
    const labels = input
      .split(",")
      .map((label) => label.trim())
      .filter(Boolean);
    if (labels.length === 0) return false;
    const count = selectedTasks.length;
    await Promise.all(
      selectedTasks.map((task) =>
        updateTask({
          id: task._id,
          tags: [...new Set([...(task.tags ?? []), ...labels])],
        }),
      ),
    );
    mutationSuccess(
      `Added labels to ${count} task${count === 1 ? "" : "s"}`,
      "tasks-bulk-labels",
    );
    onSuccess();
    return true;
  };

  return (
    <FieldPopover
      open={open}
      onOpenChange={(next) => {
        if (!next) onClose();
      }}
      opensFrom="anchor"
      align="center"
      modal
      label="Labels"
      placeholder="bug, ui, backend"
      hint="Separate labels with commas."
      submitLabel="Add labels"
      toastId="tasks-bulk-labels"
      onSubmit={addLabels}
      failureMessage={() => "Couldn't add labels"}
    >
      <span aria-hidden className="absolute bottom-16 left-1/2" />
    </FieldPopover>
  );
}
