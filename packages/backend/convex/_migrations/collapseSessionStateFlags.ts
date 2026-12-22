import type { Doc } from "../_generated/dataModel";
import { taskHandoff } from "@eva/shared/projectView";
import { handoffPatch } from "../_agentTasks/workStatus";

export function sessionStateFlagsPatch(
  session: Doc<"sessions">,
): Partial<Doc<"sessions">> | undefined {
  const handoff = taskHandoff(session);
  const patch: Partial<Doc<"sessions">> = {
    ...(session.approvedAt !== undefined ||
    session.handedToCoordinatorAt !== undefined
      ? handoffPatch(
          handoff === "with_coordinator" && session.workStatus !== "todo"
            ? "ready"
            : handoff,
        )
      : {}),
    ...(session.sandboxSetupPending !== undefined ||
    session.sandboxServicesPending !== undefined
      ? { sandboxSetupPending: undefined, sandboxServicesPending: undefined }
      : {}),
    ...(session.mergedIntoSessionId !== undefined &&
    session.workStatus !== "cancelled"
      ? { mergedIntoSessionId: undefined }
      : {}),
  };
  return Object.keys(patch).length > 0 ? patch : undefined;
}
