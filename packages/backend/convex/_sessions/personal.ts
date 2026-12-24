import type { Doc, Id } from "../_generated/dataModel";
import type { MutationCtx } from "../_generated/server";

/**
 * True for a personal session someone else started. The Board shows no
 * personal session at all; lists and search leave out only these. It is no
 * access rule: the session's link opens for everyone with repo access.
 */
export function isSomeoneElsesPersonal(
  session: Pick<Doc<"sessions">, "personal" | "createdBy" | "userId">,
  viewerId: Id<"users">,
): boolean {
  return session.personal === true && (session.createdBy ?? session.userId) !== viewerId;
}

/**
 * A personal session joins the team's work, for good: its first PR, a
 * mentioned teammate or a project makes it shared.
 */
export async function shareSession(
  ctx: MutationCtx,
  session: Pick<Doc<"sessions">, "_id" | "personal">,
): Promise<void> {
  if (session.personal === true) await ctx.db.patch(session._id, { personal: undefined });
}
