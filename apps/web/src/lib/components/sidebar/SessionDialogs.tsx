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
import { mutationError } from "@/lib/utils/mutationToast";
import {
  MarkDoneDialog,
  type SessionMarkDoneTarget,
} from "@/lib/components/sidebar/MarkDoneDialog";

export interface SessionRenameTarget {
  session: { _id: Id<"sessions"> };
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

      <MarkDoneDialog
        pathname={pathname}
        target={markDoneTarget}
        onClose={onCloseMarkDone}
        onMarkedDone={onMarkedDone}
      />
    </>
  );
}
