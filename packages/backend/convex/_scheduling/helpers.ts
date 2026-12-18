import type { MutationCtx } from "../_generated/server";
import type { Id } from "../_generated/dataModel";

export async function cancelScheduledFunction(
  ctx: MutationCtx,
  id: Id<"_scheduled_functions"> | undefined,
): Promise<void> {
  if (!id) return;
  try {
    await ctx.scheduler.cancel(id);
  } catch {
  }
}
