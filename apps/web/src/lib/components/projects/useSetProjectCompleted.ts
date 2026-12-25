import { useMutation } from "convex/react";
import { api, type Id } from "@eva/backend";
import { projectCompletedFailure } from "@eva/shared";
import { convexErrorMessage, toast } from "@vvedantb/ui";

/** Marks a project Done or reopens it. Done shows at once; a reopened project moves when the server has worked out its status. */
export function useSetProjectCompleted() {
  const setCompleted = useMutation(
    api.projects.setCompleted,
  ).withOptimisticUpdate((store, { id, completed }) => {
    if (!completed) return;
    const statuses = api.projects.listStatusesForRepo;
    for (const { args, value } of store.getAllQueries(statuses)) {
      if (!value?.some((row) => row.projectId === id)) continue;
      store.setQuery(
        statuses,
        args,
        value.map((row) =>
          row.projectId === id
            ? { ...row, stage: "done", review: undefined }
            : row,
        ),
      );
    }
  });
  return async (id: Id<"projects">, completed: boolean) => {
    try {
      await setCompleted({ id, completed });
    } catch (error) {
      toast.error(
        convexErrorMessage(error, projectCompletedFailure(completed)),
        { id: "project-completed" },
      );
    }
  };
}
