import type { MutationCtx } from "../_generated/server";
import { upsertStreamingActivity } from "../streaming";

export async function seedSandboxStartupActivity(
  ctx: MutationCtx,
  entityId: string,
  label = "Starting sandbox...",
): Promise<void> {
  await upsertStreamingActivity(ctx, {
    entityId,
    currentActivity: JSON.stringify([{ type: "tool", label, status: "active" }]),
  });
}
