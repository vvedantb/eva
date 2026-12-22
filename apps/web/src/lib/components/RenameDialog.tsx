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
import { mutationError, mutationSuccess } from "@/lib/utils/mutationToast";

interface RenameDialogProps {
  /** What is renamed, in lower case ("project"): used in the title and toasts. */
  noun: string;
  title: string;
  open: boolean;
  onClose: () => void;
  onSave: (title: string) => Promise<null>;
}

export function RenameDialog({ open, onClose, ...form }: RenameDialogProps) {
  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        if (!next) onClose();
      }}
    >
      <DialogContent onClick={(event) => event.stopPropagation()}>
        <DialogHeader>
          <DialogTitle>Rename {form.noun}</DialogTitle>
        </DialogHeader>
        {open ? <RenameForm {...form} onClose={onClose} /> : null}
      </DialogContent>
    </Dialog>
  );
}

function RenameForm({
  noun,
  title,
  onClose,
  onSave,
}: Omit<RenameDialogProps, "open">) {
  const [value, setValue] = useState(title);
  const [isSaving, setIsSaving] = useState(false);
  const trimmed = value.trim();
  const toastId = `${noun}-rename`;

  const save = () => {
    if (!trimmed || isSaving) return;
    setIsSaving(true);
    onSave(trimmed).then(
      () => {
        mutationSuccess(
          `${noun.charAt(0).toUpperCase()}${noun.slice(1)} renamed`,
          toastId,
        );
        onClose();
      },
      () => {
        mutationError(`Couldn't rename ${noun}`, toastId);
        setIsSaving(false);
      },
    );
  };

  return (
    <>
      <Input
        value={value}
        aria-label="Title"
        onChange={(event) => setValue(event.target.value)}
        onKeyDown={(event) => {
          if (event.key === "Enter") {
            event.preventDefault();
            save();
          }
        }}
        autoFocus
      />
      <DialogFooter>
        <Button variant="ghost" onClick={onClose} disabled={isSaving}>
          Cancel
        </Button>
        <Button disabled={!trimmed || isSaving} onClick={save}>
          {isSaving ? "Saving…" : "Save"}
        </Button>
      </DialogFooter>
    </>
  );
}
