import type { OptimisticLocalStore } from "convex/browser";
import type { Id } from "@eva/backend";
import {
  patchQuickTaskPages,
  type QuickTaskPatch,
} from "@eva/shared/quickTaskColumns";

export function patchQuickTask(
  localStore: OptimisticLocalStore,
  taskId: Id<"agentTasks">,
  patch: QuickTaskPatch | "remove",
) {
  patchQuickTaskPages(localStore, taskId, patch);
}
