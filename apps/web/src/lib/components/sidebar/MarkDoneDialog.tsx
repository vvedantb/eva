import {
  Button,
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@vvedantb/ui";
import { DONE_LABELS } from "@eva/shared";
import {
  useMarkSessionDone,
  type MarkDoneTarget,
} from "@/lib/components/sidebar/useMarkSessionDone";

export interface SessionMarkDoneTarget extends MarkDoneTarget {
  session: MarkDoneTarget["session"] & { title: string };
}

export function MarkDoneDialog({
  pathname,
  target,
  onClose,
  onMarkedDone,
}: {
  pathname: string;
  target: SessionMarkDoneTarget | null;
  onClose: () => void;
  onMarkedDone?: () => void;
}) {
  const { markDone, isMarkingDone } = useMarkSessionDone();

  return (
    <Dialog
      open={target !== null}
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
    >
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{DONE_LABELS.markDone}</DialogTitle>
        </DialogHeader>
        <p className="text-sm text-muted-foreground">
          This stops the sandbox for{" "}
          <span className="font-medium text-foreground">
            {target?.session.title}
          </span>
          . Open pull requests stay open. A new message reopens it.
        </p>
        <DialogFooter>
          <Button variant="ghost" onClick={onClose} disabled={isMarkingDone}>
            Cancel
          </Button>
          <Button
            disabled={isMarkingDone}
            onClick={() => {
              if (!target) return;
              void markDone(target, pathname, () => {
                onClose();
                if (onMarkedDone) onMarkedDone();
              });
            }}
          >
            {isMarkingDone ? "Marking as Done…" : DONE_LABELS.markDone}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
