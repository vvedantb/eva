import { v, type Infer } from "convex/values";
import { sandboxPausedAlertText, SANDBOX_STOPPED_ALERT } from "@eva/shared";

export const stopReasonValidator = v.optional(
  v.union(
    v.object({
      kind: v.literal("idle"),
      idleMinutes: v.number(),
    }),
    v.object({ kind: v.literal("task") }),
  ),
);

export type StopReason = Infer<typeof stopReasonValidator>;

export function stopPostsDivider(reason: StopReason): boolean {
  return reason?.kind !== "task";
}

export function stopAlertText(reason: StopReason): string {
  if (reason?.kind === "idle") return sandboxPausedAlertText(reason.idleMinutes);
  return SANDBOX_STOPPED_ALERT;
}
