import type { Doc } from "../_generated/dataModel";
import { taskHandoff, type TaskHandoff } from "@eva/shared/projectView";

type TaskStatus = NonNullable<Doc<"sessions">["workStatus"]>;

/** Writes `handoff` and clears the two timestamps it replaces, so `taskHandoff` never reads a stale one. */
export function handoffPatch(handoff: TaskHandoff | undefined) {
  return { handoff, approvedAt: undefined, handedToCoordinatorAt: undefined };
}

/**
 * The one rule for a change of work status. A task with the coordinator leaves
 * `todo` in two ways: a run takes it over (`ready`), or a person moves it and
 * it is handed over again if it comes back. Only a cancelled task can point at
 * the task it was merged into.
 */
export function workStatusPatch(
  session: Pick<
    Doc<"sessions">,
    "workStatus" | "handoff" | "approvedAt" | "handedToCoordinatorAt"
  >,
  workStatus: TaskStatus,
  by: "run" | "person",
) {
  const leavesCoordinator =
    workStatus !== "todo" && taskHandoff(session) === "with_coordinator";
  return {
    workStatus,
    updatedAt: Date.now(),
    ...(workStatus === "cancelled" ? {} : { mergedIntoSessionId: undefined }),
    ...(leavesCoordinator
      ? handoffPatch(by === "run" ? "ready" : undefined)
      : {}),
  };
}
