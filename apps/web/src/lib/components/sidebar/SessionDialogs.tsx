import { useMutation } from "convex/react";
import { api, type Id } from "@eva/backend";
import { useState } from "react";
import {
  Button,
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  Input,
} from "@vvedantb/ui";
import { DONE_LABELS } from "@eva/shared";
import { mutationError, mutationSuccess } from "@/lib/utils/mutationToast";
import {
  useMarkSessionDone,
  type MarkDoneTarget,
} from "@/lib/components/sidebar/useMarkSessionDone";

export interface SessionRenameTarget {
  session: { _id: Id<"sessions"> };
}

export interface SessionMarkDoneTarget extends MarkDoneTarget {
  session: MarkDoneTarget["session"] & { title: string };
}

interface SessionDialogsProps {
  pathname: string;
  renameTarget: SessionRenameTarget | null;
  renameValue: string;
  onRenameValueChange: (value: string) => void;
  onCloseRename: () => void;
  markDoneTarget: SessionMarkDoneTarget | null;
  onCloseMarkDone: () => void;
  onMarkedDone?: () => void;
}

/**
 * Rename and Mark as Done confirm dialogs shared by every session menu: the
 * sessions sidebar, the Chrome session tab strip and the chat header.
 */
export function SessionDialogs({
  pathname,
  renameTarget,
  renameValue,
  onRenameValueChange,
  onCloseRename,
  markDoneTarget,
  onCloseMarkDone,
  onMarkedDone,
}: SessionDialogsProps) {
  const [isRenaming, setIsRenaming] = useState(false);
  const { markDone, isMarkingDone } = useMarkSessionDone();
  const updateSession = useMutation(api.sessions.update);

  const saveRename = () => {
    if (!renameTarget || !renameValue.trim()) return;
    void (async () => {
      setIsRenaming(true);
      try {
        await updateSession({
          id: renameTarget.session._id,
          title: renameValue.trim(),
        });
        mutationSuccess("Session renamed", "session-rename");
        onCloseRename();
      } catch {
        mutationError("Couldn't rename session", "session-rename");
        setIsRenaming(false);
        return;
      }
      setIsRenaming(false);
    })();
  };

  return (
    <>
      <Dialog
        open={renameTarget !== null}
        onOpenChange={(open) => {
          if (!open) onCloseRename();
        }}
      >
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Rename session</DialogTitle>
          </DialogHeader>
          <Input
            value={renameValue}
            onChange={(e) => onRenameValueChange(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter" && renameValue.trim() && renameTarget) {
                e.preventDefault();
                saveRename();
              }
            }}
            autoFocus
          />
          <DialogFooter>
            <Button
              variant="ghost"
              onClick={onCloseRename}
              disabled={isRenaming}
            >
              Cancel
            </Button>
            <Button
              disabled={!renameValue.trim() || isRenaming}
              onClick={saveRename}
            >
              {isRenaming ? "Saving…" : "Save"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog
        open={markDoneTarget !== null}
        onOpenChange={(open) => {
          if (!open) onCloseMarkDone();
        }}
      >
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{DONE_LABELS.markDone}</DialogTitle>
          </DialogHeader>
          <p className="text-sm text-muted-foreground">
            This stops the sandbox for{" "}
            <span className="font-medium text-foreground">
              {markDoneTarget?.session.title}
            </span>
            . Open pull requests stay open. A new message reopens it.
          </p>
          <DialogFooter>
            <Button
              variant="ghost"
              onClick={onCloseMarkDone}
              disabled={isMarkingDone}
            >
              Cancel
            </Button>
            <Button
              disabled={isMarkingDone}
              onClick={() => {
                if (!markDoneTarget) return;
                void markDone(markDoneTarget, pathname, () => {
                  onCloseMarkDone();
                  if (onMarkedDone) onMarkedDone();
                });
              }}
            >
              {isMarkingDone ? "Marking as Done…" : DONE_LABELS.markDone}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}
