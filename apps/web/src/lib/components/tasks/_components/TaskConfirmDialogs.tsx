import { RESOLVE_CONFLICTS_CONFIRM } from "@eva/shared";
import { ConfirmDialog } from "@vvedantb/ui";

type TaskConfirmDialogProps = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onConfirm: () => void;
  isLoading: boolean;
};

function closeThen(
  onOpenChange: (open: boolean) => void,
  onConfirm: () => void,
): () => void {
  return () => {
    onOpenChange(false);
    onConfirm();
  };
}

export function ResolveConfirmDialog({
  onOpenChange,
  onConfirm,
  isLoading,
  ...props
}: TaskConfirmDialogProps) {
  return (
    <ConfirmDialog
      {...props}
      size="md"
      pending={isLoading}
      onOpenChange={onOpenChange}
      onConfirm={closeThen(onOpenChange, onConfirm)}
      {...RESOLVE_CONFLICTS_CONFIRM}
    />
  );
}
