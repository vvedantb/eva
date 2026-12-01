import type { OptimisticLocalStore } from "convex/browser";
import { api, type Id } from "@eva/backend";
import {
  patchQuickTaskPages,
  type QuickTaskPatch,
} from "@eva/shared/quickTaskColumns";
import { patchLoadedQuery } from "@vvedantb/server";

/**
 * One optimistic change to a quick task everywhere the web shows it: the
 * board and list pages (`patchQuickTaskPages`) and the app's full task list
 * (`getAllTasks`, read by the task page and its neighbours). `"remove"` drops
 * the task (archive, move to another app).
 */
export function patchQuickTask(
  localStore: OptimisticLocalStore,
  repoId: Id<"githubRepos"> | undefined,
  taskId: Id<"agentTasks">,
  patch: QuickTaskPatch | "remove",
) {
  patchQuickTaskPages(localStore, taskId, patch);
  if (repoId === undefined) return;
  patchLoadedQuery(localStore, api.agentTasks.getAllTasks, { repoId }, (tasks) =>
    patch === "remove"
      ? tasks.filter((task) => task._id !== taskId)
      : tasks.map((task) => (task._id === taskId ? { ...task, ...patch } : task)),
  );
}
