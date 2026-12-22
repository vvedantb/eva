import { useMutation } from "convex/react";
import { api } from "@eva/backend";
import type { Id } from "@eva/backend";
import { patchLoadedQuery } from "@vvedantb/server";

export function useUpdateProject(projectId: Id<"projects">) {
  return useMutation(api.projects.update).withOptimisticUpdate(
    (localStore, args) => {
      const {
        id: _id,
        priority,
        projectLead,
        ...safeFields
      } = args;
      patchLoadedQuery(
        localStore,
        api.projects.get,
        { id: projectId },
        (current) =>
          current && {
            ...current,
            ...safeFields,
            ...(priority !== undefined
              ? { priority: priority ?? undefined }
              : {}),
            ...(projectLead !== undefined
              ? { projectLead: projectLead ?? undefined }
              : {}),
          },
      );
    },
  );
}
