import { sessionBoardAction } from "@eva/shared/sessionBoard";
import { ConvexError, v } from "convex/values";
import type { Doc, Id } from "../_generated/dataModel";
import type { MutationCtx } from "../_generated/server";
import { authMutation, getSessionWithAccess } from "../functions";

/**
 * True for a personal session someone else started. The Board shows no
 * personal session at all; lists and search leave out only these. It is no
 * access rule: the session's link opens for everyone with repo access.
 */
export function isSomeoneElsesPersonal(
  session: Pick<Doc<"sessions">, "personal" | "createdBy" | "userId">,
  viewerId: Id<"users">,
): boolean {
  return session.personal !== undefined && (session.createdBy ?? session.userId) !== viewerId;
}

/** A mentioned teammate makes a personal session the team's, even one its starter removed from the Board. */
export async function shareSession(
  ctx: MutationCtx,
  session: Pick<Doc<"sessions">, "_id" | "personal">,
): Promise<void> {
  if (session.personal !== undefined) await ctx.db.patch(session._id, { personal: undefined });
}

/** Puts the viewer's own session on the Board or takes it off (`sessionBoardAction` says who may). */
export const setOnBoard = authMutation({
  args: { id: v.id("sessions"), onBoard: v.boolean() },
  returns: v.null(),
  handler: async (ctx, args) => {
    const session = await getSessionWithAccess(ctx.db, args.id, ctx.userId);
    const action = sessionBoardAction(session, ctx.userId);
    if (action === null) {
      throw new ConvexError("Only the person who started a running session can change this.");
    }
    if (action === (args.onBoard ? "add" : "remove")) {
      await ctx.db.patch(args.id, { personal: args.onBoard ? undefined : "removed" });
    }
    return null;
  },
});
