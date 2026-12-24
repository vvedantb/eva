import { v } from "convex/values";
import { internal } from "../_generated/api";
import type { Doc } from "../_generated/dataModel";
import { internalAction } from "../_generated/server";
import { sleep } from "../_shared/async";

const POLL_INTERVAL_MS = 250;
const MAX_WAIT_MS = 8 * 60 * 1000;

export function isRestoring(
  session: Pick<Doc<"sessions">, "restoringUntil">,
): boolean {
  return (session.restoringUntil ?? 0) > Date.now();
}

export const waitForSessionSetup = internalAction({
  args: { sessionId: v.id("sessions") },
  returns: v.number(),
  handler: async (ctx, args): Promise<number> => {
    const startedAt = Date.now();
    while (Date.now() - startedAt < MAX_WAIT_MS) {
      const session = await ctx.runQuery(internal.sessions.getInternal, {
        id: args.sessionId,
      });
      if (
        !session ||
        (session.sandboxSetupPending !== true && !isRestoring(session))
      ) {
        return Date.now() - startedAt;
      }
      await sleep(POLL_INTERVAL_MS);
    }
    console.warn(
      `[sessionWorkflow] waitForSessionSetup timed out after ${MAX_WAIT_MS}ms sessionId=${args.sessionId}; launching anyway`,
    );
    return Date.now() - startedAt;
  },
});
