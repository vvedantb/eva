import {
  Button,
  CrossfadeIcon,
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  Spinner,
} from "@vvedantb/ui";
import { IconGitPullRequestClosed } from "@tabler/icons-react";

export function PrCloseDialog({
  prNumber,
  open,
  onOpenChange,
  onConfirm,
  closing,
}: {
  prNumber: number;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onConfirm: () => void;
  closing: boolean;
}) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>
            Close pull request #{prNumber} without merging?
          </DialogTitle>
          <DialogDescription>
            Reviewers are notified and CI stops. You can reopen it later.
          </DialogDescription>
        </DialogHeader>
        <DialogFooter>
          <Button
            variant="ghost"
            onClick={() => onOpenChange(false)}
            disabled={closing}
          >
            Cancel
          </Button>
          <Button variant="destructive" onClick={onConfirm} disabled={closing}>
            <CrossfadeIcon
              show={closing}
              trueKey="loading"
              falseKey="idle"
              variant="soft"
              className="relative flex size-3.5 items-center justify-center"
              whenTrue={<Spinner size="sm" />}
              whenFalse={<IconGitPullRequestClosed size={14} />}
            />
            {closing ? "Closing" : "Close pull request"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
