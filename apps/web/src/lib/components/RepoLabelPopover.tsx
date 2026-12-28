import type { ReactElement } from "react";
import type { Id } from "@eva/backend";
import { FieldPopover } from "@/lib/components/FieldPopover";
import type { useRenamePopover } from "@/lib/components/rename/RenamePopover";
import { useSetRepoLabel } from "@/lib/hooks/useSetRepoLabel";

/** Sets a codebase's display name; empty goes back to the default. */
export function RepoLabelPopover({
  rename,
  repoId,
  label,
  fallbackName,
  teamId,
  align,
  children,
}: {
  rename: ReturnType<typeof useRenamePopover>;
  repoId: Id<"githubRepos">;
  label: string | undefined;
  fallbackName: string;
  teamId?: Id<"teams">;
  align?: "start" | "end";
  children: ReactElement;
}) {
  const setLabel = useSetRepoLabel(teamId);
  return (
    <FieldPopover
      open={rename.open}
      onOpenChange={rename.setOpen}
      opensFrom="anchor"
      align={align}
      initialValue={label}
      allowEmpty
      label="Display name"
      placeholder={fallbackName}
      hint={`Shown in the sidebar instead of ${fallbackName}. Leave empty to use the default.`}
      submitLabel="Save"
      toastId="repo-label-save"
      onSubmit={(value) => setLabel({ repoId, label: value })}
      failureMessage={() => "Couldn't save display name"}
    >
      {children}
    </FieldPopover>
  );
}
