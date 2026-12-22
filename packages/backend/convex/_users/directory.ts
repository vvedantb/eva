import type { GenericDatabaseReader } from "convex/server";
import type { DataModel, Id } from "../_generated/dataModel";
import { SMALL_SET_LIMIT } from "../_shared/readLimits";

export function collectDirectoryUserIds<TUserId>(
  self: TUserId,
  members: ReadonlyArray<{ userId: TUserId }>,
): TUserId[] {
  const ids = new Set<TUserId>([self]);
  for (const member of members) {
    ids.add(member.userId);
  }
  return [...ids];
}

export async function isDirectoryPeer(
  db: GenericDatabaseReader<DataModel>,
  callerId: Id<"users">,
  targetId: Id<"users">,
): Promise<boolean> {
  if (callerId === targetId) return true;
  const memberships = await db
    .query("teamMembers")
    .withIndex("by_user", (q) => q.eq("userId", callerId))
    .take(SMALL_SET_LIMIT);
  const shared = await Promise.all(
    memberships.map((membership) =>
      db
        .query("teamMembers")
        .withIndex("by_team_and_user", (q) =>
          q.eq("teamId", membership.teamId).eq("userId", targetId),
        )
        .first(),
    ),
  );
  return shared.some((row) => row !== null);
}
