import type { OptimisticLocalStore } from "convex/browser";
import type { Id } from "@eva/backend";
import {
  patchQuickTaskPages,
  type QuickTaskPatch,
} from "@eva/shared/quickTaskColumns";

/**
 * One optimistic change to a quick task on the board and list pages
 * (`patchQuickTaskPages`). `"remove"` drops the task (archive, move to
 * another app).
 */
export function patchQuickTask(
  localStore: OptimisticLocalStore,
  taskId: Id<"agentTasks">,
  patch: QuickTaskPatch | "remove",
) {
  patchQuickTaskPages(localStore, taskId, patch);
}
