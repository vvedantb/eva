import { useId, useState } from "react";
import { useWhileMounted } from "@eva/shared/whileMounted";
import type { Id } from "@eva/backend";
import {
  Button,
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  Input,
  Spinner,
} from "@vvedantb/ui";
import { useSetRepoLabel } from "@/lib/hooks/useSetRepoLabel";
import { catchMutationError } from "@/lib/utils/mutationToast";

interface RepoLabelDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  repoId: Id<"githubRepos">;
  label: string | undefined;
  fallbackName: string;
  teamId?: Id<"teams">;
}

export function RepoLabelDialog({
  open,
  onOpenChange,
  repoId,
  label,
  fallbackName,
  teamId,
}: RepoLabelDialogProps) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-md">
        {open ? (
          <RepoLabelForm
            key={repoId}
            repoId={repoId}
            label={label}
            fallbackName={fallbackName}
            teamId={teamId}
            onOpenChange={onOpenChange}
          />
        ) : null}
      </DialogContent>
    </Dialog>
  );
}

function RepoLabelForm({
  repoId,
  label,
  fallbackName,
  teamId,
  onOpenChange,
}: {
  repoId: Id<"githubRepos">;
  label: string | undefined;
  fallbackName: string;
  teamId?: Id<"teams">;
  onOpenChange: (open: boolean) => void;
}) {
  const setLabel = useSetRepoLabel(teamId);
  const [value, setValue] = useState(label ?? "");
  const [saving, setSaving] = useState(false);
  const fieldId = useId();
  const closeAfterSave = useWhileMounted(() => onOpenChange(false));

  const save = async () => {
    setSaving(true);
    try {
      await catchMutationError(
        setLabel({ repoId, label: value }),
        "Couldn't save display name",
        "repo-label-save",
      );
      closeAfterSave();
    } catch {
      setSaving(false);
      return;
    }
    setSaving(false);
  };

  return (
    <>
      <DialogHeader>
        <DialogTitle>Rename</DialogTitle>
      </DialogHeader>
      <div className="space-y-2">
        <label htmlFor={fieldId} className="text-sm font-medium">
          Display name
        </label>
        <Input
          id={fieldId}
          value={value}
          onChange={(e) => setValue(e.target.value)}
          placeholder={fallbackName}
          autoFocus
          onKeyDown={(e) => {
            if (e.key === "Enter") {
              e.preventDefault();
              void save();
            }
          }}
        />
        <p className="text-xs text-muted-foreground">
          Shown in the sidebar instead of{" "}
          <span className="font-medium text-foreground/80">{fallbackName}</span>
          . Leave empty to use the default.
        </p>
      </div>
      <DialogFooter>
        <Button
          variant="ghost"
          onClick={() => onOpenChange(false)}
          disabled={saving}
        >
          Cancel
        </Button>
        <Button onClick={() => void save()} disabled={saving}>
          {saving ? <Spinner size="sm" /> : "Save"}
        </Button>
      </DialogFooter>
    </>
  );
}
