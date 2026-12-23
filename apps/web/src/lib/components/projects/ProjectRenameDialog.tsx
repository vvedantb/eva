import type { Id } from "@eva/backend";
import { RenameDialog } from "@/lib/components/RenameDialog";
import { useUpdateProject } from "@/lib/components/projects/useUpdateProject";

export function ProjectRenameDialog({
  project,
  open,
  onClose,
}: {
  project: { _id: Id<"projects">; title: string };
  open: boolean;
  onClose: () => void;
}) {
  const updateProject = useUpdateProject(project._id);
  return (
    <RenameDialog
      noun="project"
      title={project.title}
      open={open}
      onClose={onClose}
      onSave={(title) => updateProject({ id: project._id, title })}
    />
  );
}
