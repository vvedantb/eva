import { v, type Infer } from "convex/values";
import { internalQuery, type QueryCtx } from "../_generated/server";
import { resolveSandboxOwnerState } from "../sandboxIdlePause";
import { isSupersededStart, ownsSandboxStop } from "./transitions";

const startFields = {
  sessionId: v.id("sessions"),
  startAttempt: v.optional(v.number()),
};

/**
 * Why a caller stops a sandbox, so `stopSandbox` can check just before the VM
 * goes down that the reason still holds:
 *   - `session_stop` — the session is stopping, on this start.
 *   - `failed_start` — this start failed or was aborted, and none came after.
 *   - `unwanted`     — no session or automation run wants the VM.
 */
export const stopReasonGuardValidator = v.union(
  v.object({ kind: v.literal("session_stop"), ...startFields }),
  v.object({ kind: v.literal("failed_start"), ...startFields }),
  v.object({ kind: v.literal("unwanted") }),
);
type StopReasonGuard = Infer<typeof stopReasonGuardValidator>;

async function holds(
  ctx: QueryCtx,
  sandboxId: string,
  guard: StopReasonGuard,
): Promise<boolean> {
  if (guard.kind === "unwanted") {
    return (await resolveSandboxOwnerState(ctx, sandboxId)).state !== "wanted";
  }
  const session = await ctx.db.get(guard.sessionId);
  if (session === null) return true;
  return guard.kind === "session_stop"
    ? ownsSandboxStop(session, guard.startAttempt)
    : !isSupersededStart(session.sandboxStartAttempt, guard.startAttempt);
}

/** False once a stop no longer applies, so a late stop leaves a restarted sandbox alone. */
export const stopStillApplies = internalQuery({
  args: { sandboxId: v.string(), guard: stopReasonGuardValidator },
  returns: v.boolean(),
  handler: async (ctx, args) => await holds(ctx, args.sandboxId, args.guard),
});
