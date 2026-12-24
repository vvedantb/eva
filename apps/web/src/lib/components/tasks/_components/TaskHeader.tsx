import { useState } from "react";
import { Input } from "@vvedantb/ui";
import { useMutation } from "convex/react";
import { api } from "@eva/backend";
import type { Id } from "@eva/backend";
import { patchLoadedQuery } from "@vvedantb/server";
import { catchMutationError } from "@/lib/utils/mutationToast";
import { taskTextLockReason } from "@eva/shared/taskDetail";

export function TaskHeader({
  numId,
  title,
  canEditTaskText,
  taskId,
}: {
  numId: number | undefined;
  title: string | undefined;
  canEditTaskText: boolean;
  taskId: Id<"sessions">;
}) {
  const [edit, setEdit] = useState<{ from: string; text: string } | null>(null);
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

  return (
    <div className="flex max-sm:min-w-0 items-center gap-2">
      {numId && (
        <span className="max-sm:shrink-0 font-mono tabular-nums text-muted-foreground">
          #{numId}
        </span>
      )}
      {edit ? (
        <Input
          value={edit.text}
          onChange={(e) => setEdit({ ...edit, text: e.target.value })}
          onBlur={() => {
            const trimmed = edit.text.trim();
            const edited = edit.text !== edit.from;
            if (canEditTaskText && edited && trimmed && trimmed !== title) {
              void catchMutationError(
                updateTask({ id: taskId, title: trimmed }),
                "Couldn't save title",
                "task-title-save",
              );
            }
            setEdit(null);
          }}
          onKeyDown={(e) => {
            if (e.key === "Enter") {
              e.currentTarget.blur();
            } else if (e.key === "Escape") {
              setEdit(null);
            }
          }}
          autoFocus
          className="flex-1 text-xl font-medium h-auto px-1 -mx-1 py-0 border-none shadow-none focus-visible:ring-0 bg-surface-secondary/50 rounded"
        />
      ) : canEditTaskText ? (
        <button
          type="button"
          onClick={() => {
            setEdit({ from: title ?? "", text: title ?? "" });
          }}
          className="-mx-1 max-sm:min-w-0 rounded px-1 text-left text-xl font-medium max-sm:wrap-break-word hover:bg-surface-secondary/50"
        >
          {title}
        </button>
      ) : (
        <span
          title={taskTextLockReason("Title")}
          className="max-sm:min-w-0 text-xl font-medium max-sm:wrap-break-word"
        >
          {title}
        </span>
      )}
    </div>
  );
}
