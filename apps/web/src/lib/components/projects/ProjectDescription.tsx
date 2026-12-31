import { useState } from "react";
import { cn } from "@vvedantb/ui";
import type { Id } from "@eva/backend";
import { MarkdownEditor } from "@/lib/components/tasks/_components/MarkdownEditor";
import { useUpdateProject } from "./useUpdateProject";
import { catchMutationError } from "@/lib/utils/mutationToast";

export function ProjectDescription({
  description,
  projectId,
  className,
  clamp = true,
  readOnly,
}: {
  description: string | undefined;
  projectId: Id<"projects">;
  className?: string;
  clamp?: boolean;
  readOnly: boolean;
}) {
  const [isEditing, setIsEditing] = useState(false);
  const updateProject = useUpdateProject(projectId);

  const desc = description ?? "";

  const handleSave = (markdown: string, edited: boolean) => {
    const trimmed = markdown.trim();
    if (edited && trimmed !== desc) {
      void catchMutationError(
        updateProject({ id: projectId, description: trimmed }),
        "Couldn't save the description",
        "project-description",
      );
    }
    setIsEditing(false);
  };

  const handleClick = () => {
    if (!isEditing) setIsEditing(true);
  };

  return (
    <div className={cn("px-3 pt-3 pb-2", className)}>
      <div className="text-2xs font-medium text-muted-foreground mb-1">
        Project context
      </div>
      <div
        title={
          isEditing || readOnly
            ? undefined
            : "Acts as the project's system prompt for Eva chat and tasks"
        }
        className={cn(
          "relative min-h-6 overflow-x-hidden rounded px-2 py-1 -mx-2 -my-1",
          !isEditing && !readOnly && "hover:bg-surface-secondary/50",
          !isEditing && clamp && "max-h-[20dvh] overflow-y-auto scrollbar",
        )}
      >
        {!isEditing && !readOnly ? (
          <button
            type="button"
            aria-label="Edit project context"
            onClick={handleClick}
            className="absolute inset-0 z-1 cursor-pointer rounded focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-ring/35"
          />
        ) : null}
        <MarkdownEditor
          content={desc}
          editable={isEditing}
          placeholder="Click to add project context (used as system prompt for Eva chat and tasks)..."
          onBlur={handleSave}
          className="text-sm text-muted-foreground"
        />
      </div>
    </div>
  );
}
