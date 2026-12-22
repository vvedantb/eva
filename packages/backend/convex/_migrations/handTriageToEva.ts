import { taskHandoff } from "@eva/shared/projectView";
import type { Doc } from "../_generated/dataModel";
import type { MutationCtx } from "../_generated/server";
import { isEntityArchived } from "../numId";
import {
  handTasksToCoordinator,
  listProjectTasks,
} from "../_projects/scheduler";

export async function handProjectTriageToEva(
  ctx: MutationCtx,
  project: Doc<"projects">,
): Promise<number> {
  if (isEntityArchived(project)) return 0;
  const waiting = (await listProjectTasks(ctx.db, project._id)).filter(
    (task) => task.workStatus === "todo" && taskHandoff(task) === undefined,
  );
  if (waiting.length === 0) return 0;
  const handed = await handTasksToCoordinator(
    ctx,
    project._id,
    waiting.map((task) => task._id),
    `handTriageToEva:${project._id}`,
  );
  return handed.length;
}
