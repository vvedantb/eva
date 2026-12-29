import type { ReactElement } from "react";
import { useAction } from "convex/react";
import { api, type Id } from "@eva/backend";
import { useUpdateProject } from "@/lib/components/projects/useUpdateProject";
import {
  RenamePopover,
  type useRenamePopover,
} from "@/lib/components/rename/RenamePopover";

export function ProjectRenamePopover({
  project,
  rename,
  children,
}: {
  project: { _id: Id<"projects">; title: string };
  rename: ReturnType<typeof useRenamePopover>;
  children: ReactElement;
}) {
  const updateProject = useUpdateProject(project._id);
  const suggestTitle = useAction(api.textGen.suggestProjectTitle);
  return (
    <RenamePopover
      noun="project"
      title={project.title}
      rename={rename}
      onSave={(title) => updateProject({ id: project._id, title })}
      onRegenerate={() => suggestTitle({ projectId: project._id })}
    >
      {children}
    </RenamePopover>
  );
}
