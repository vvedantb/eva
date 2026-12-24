import { boardAction } from "@eva/shared/boardAction";
import { ConvexError, v } from "convex/values";
import type { Doc } from "../_generated/dataModel";
import type { MutationCtx } from "../_generated/server";
import { authMutation, getSessionWithAccess } from "../functions";

/** A mentioned teammate puts a personal session, or its project, on the team's Board. */
export async function shareWork(
  ctx: MutationCtx,
  session: Doc<"sessions"> | null,
  project: Doc<"projects"> | null,
): Promise<void> {
  if (session?.personal) await ctx.db.patch(session._id, { personal: undefined });
  if (project?.personal) await ctx.db.patch(project._id, { personal: undefined });
}

/** Puts the viewer's own session on the Board or takes it off (`boardAction` says who may). */
export const setOnBoard = authMutation({
  args: { id: v.id("sessions"), onBoard: v.boolean() },
  returns: v.null(),
  handler: async (ctx, args) => {
    const session = await getSessionWithAccess(ctx.db, args.id, ctx.userId);
    const action = boardAction(session, ctx.userId);
    if (action === null) {
      throw new ConvexError("Only the person who started a running session can change this.");
    }
    if (action === (args.onBoard ? "add" : "remove")) {
      await ctx.db.patch(args.id, { personal: args.onBoard ? undefined : true });
    }
    return null;
  },
});
