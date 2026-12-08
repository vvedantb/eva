import { useQuery } from "convex/react";
import { projectStatusHooks } from "@eva/shared/projectStatusHooks";

export type { ProjectTaskListRow } from "@eva/shared/projectStatusHooks";

export const { useProjectTaskStatus, useProjectTaskNotes } =
  projectStatusHooks(useQuery);
