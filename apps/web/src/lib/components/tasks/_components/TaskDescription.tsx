import { useState, useRef } from "react";
import { cn, Button } from "@vvedantb/ui";
import { IconPencil } from "@tabler/icons-react";
import { useMutation } from "convex/react";
import { api } from "@eva/backend";
import type { Id } from "@eva/backend";
import { patchLoadedQuery } from "@vvedantb/server";
import { useRepo } from "@/lib/contexts/RepoContext";
import { MarkdownMentionText } from "@/lib/components/chat/MarkdownMentionText";
import {
  DescriptionMentionEditor,
  type DescriptionMentionEditorHandle,
} from "./DescriptionMentionEditor";
import { taskTextLockReason } from "@eva/shared/taskDetail";
import { useAddTaskFiles } from "./useAddTaskFiles";
import { catchMutationError } from "@/lib/utils/mutationToast";

function stripHtml(raw: string): string {
  return raw
    .replace(/<\/(p|div|li)>\s*/gi, "\n")
    .replace(/<br\s*\/?>/gi, "\n")
    .replace(/<\/?[a-z][^>]*>/gi, "")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

export function TaskDescription({
  description,
  canEditTaskText,
  taskId,
}: {
  description: string | undefined;
  canEditTaskText: boolean;
  taskId: Id<"sessions">;
}) {
  const { basePath } = useRepo();
  const [edit, setEdit] = useState<{ from: string; text: string } | null>(null);
  const isEditing = edit !== null;
  const mentionRef = useRef<DescriptionMentionEditorHandle>(null);
  const addFiles = useAddTaskFiles(taskId);

  const updateTask = useMutation(api.sessions.updateWork).withOptimisticUpdate(
    (localStore, args) => {
      const {
        id: _id,
        priority,
        projectId,
        ...safeFields
      } = args;
      patchLoadedQuery(
        localStore,
        api.sessions.getWork,
        { id: taskId },
        (cached) =>
          cached && {
            ...cached,
            ...safeFields,
            ...(priority !== undefined
              ? { priority: priority ?? undefined }
              : {}),
            ...(projectId !== undefined
              ? { projectId: projectId ?? undefined }
              : {}),
          },
      );
    },
  );

  const desc = stripHtml(description ?? "");

  const handleSave = () => {
    if (!edit) return;
    const tokenized = mentionRef.current?.tokenize(edit.text) ?? edit.text;
    const trimmed = tokenized.trim();
    if (canEditTaskText && edit.text !== edit.from && trimmed !== desc) {
      void catchMutationError(
        updateTask({ id: taskId, description: trimmed }),
        "Couldn't save the description",
        "task-description",
      );
    }
    setEdit(null);
  };

  const handleClick = () => {
    if (!isEditing && canEditTaskText) {
      setEdit({ from: desc, text: desc });
      requestAnimationFrame(() => {
        const element = mentionRef.current?.getElement();
        if (!element) return;
        element.focus();
        const selection = window.getSelection();
        selection?.selectAllChildren(element);
        selection?.collapseToEnd();
      });
    }
  };

  const isEmptyPlaceholder = !isEditing && !desc;

  return (
    <div className="group">
      <div
        onClick={isEmptyPlaceholder ? undefined : handleClick}
        title={
          !isEditing && !canEditTaskText
            ? taskTextLockReason("Description")
            : undefined
        }
        className={cn(
          "min-h-6 overflow-x-hidden rounded px-2 py-1 -mx-2 -my-1",
          !isEditing &&
            canEditTaskText &&
            !isEmptyPlaceholder &&
            "cursor-pointer hover:bg-surface-secondary/50",
        )}
      >
        {edit ? (
          <div
            onKeyDown={(event) => {
              if (event.key !== "Escape" || event.defaultPrevented) return;
              event.preventDefault();
              event.stopPropagation();
              setEdit(null);
            }}
          >
            <DescriptionMentionEditor
              ref={mentionRef}
              value={edit.text}
              onValueChange={(text) => setEdit({ ...edit, text })}
              onBlur={handleSave}
              onImageFiles={(files) => void addFiles.add(files)}
              placeholder="Add description..."
              minHeight="min-h-[160px]"
            />
          </div>
        ) : desc ? (
          <MarkdownMentionText
            text={desc}
            repoBasePath={basePath}
            className="text-sm text-muted-foreground wrap-break-word [&>*:first-child]:mt-0 [&>*:last-child]:mb-0"
          />
        ) : canEditTaskText ? (
          <button
            type="button"
            onClick={handleClick}
            className="rounded text-sm text-muted-foreground/60 max-sm:flex max-sm:min-h-10 max-sm:w-full max-sm:items-center max-sm:text-left max-sm:hover:bg-surface-secondary/50"
          >
            Add description...
          </button>
        ) : (
          <p className="text-sm text-muted-foreground/60">No description</p>
        )}
      </div>

      {!isEditing && desc && canEditTaskText ? (
        <div className="mt-1.5 sm:hidden">
          <Button
            type="button"
            size="icon-sm"
            variant="ghost"
            onClick={handleClick}
            aria-label="Edit description"
            className="text-muted-foreground"
          >
            <IconPencil size={14} />
          </Button>
        </div>
      ) : null}
    </div>
  );
}
