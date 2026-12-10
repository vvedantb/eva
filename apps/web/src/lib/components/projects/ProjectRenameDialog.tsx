import { useState } from "react";
import type { Id } from "@eva/backend";
import {
  Button,
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  Input,
} from "@vvedantb/ui";
import { useUpdateProject } from "@/lib/components/projects/useUpdateProject";
import { mutationError, mutationSuccess } from "@/lib/utils/mutationToast";

/**
 * The project menu's Rename: the session Rename dialog (`SessionDialogs`) for
 * a project. Renders beside the menu, not in it: Radix unmounts menu content
 * on close.
 */
export function ProjectRenameDialog({
  project,
  open,
  onClose,
}: {
  project: { _id: Id<"projects">; title: string };
  open: boolean;
  onClose: () => void;
}) {
  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        if (!next) onClose();
      }}
    >
      <DialogContent onClick={(event) => event.stopPropagation()}>
        <DialogHeader>
          <DialogTitle>Rename project</DialogTitle>
        </DialogHeader>
        {open ? <RenameForm project={project} onClose={onClose} /> : null}
      </DialogContent>
    </Dialog>
  );
}

function RenameForm({
  project,
  onClose,
}: {
  project: { _id: Id<"projects">; title: string };
  onClose: () => void;
}) {
  const [value, setValue] = useState(project.title);
  const [isSaving, setIsSaving] = useState(false);
  const updateProject = useUpdateProject(project._id);
  const trimmed = value.trim();

  const save = () => {
    if (!trimmed || isSaving) return;
    setIsSaving(true);
    updateProject({ id: project._id, title: trimmed }).then(
      () => {
        mutationSuccess("Project renamed", "project-rename");
        onClose();
      },
      () => {
        mutationError("Couldn't rename project", "project-rename");
        setIsSaving(false);
      },
    );
  };

  return (
    <>
      <Input
        value={value}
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
