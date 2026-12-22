import type { MutationCtx } from "../_generated/server";
import { upsertStreamingActivity } from "../streaming";

const STARTUP_ACTIVITY = JSON.stringify([
  { type: "tool", label: "Starting sandbox...", status: "active" },
]);

export async function seedSandboxStartupActivity(
  ctx: MutationCtx,
  entityId: string,
): Promise<void> {
  await upsertStreamingActivity(ctx, {
    entityId,
    currentActivity: STARTUP_ACTIVITY,
  });
}
