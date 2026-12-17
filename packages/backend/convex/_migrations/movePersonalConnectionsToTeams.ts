import { v } from "convex/values";
import { internalMutation } from "../_generated/server";
import {
  pagedReader,
  READ_PAGE_SIZE,
  readAllPages,
} from "../_shared/readLimits";

/**
 * Sign-ins now belong to a team only. Moves each personal sign-in to its
 * owner's Personal team, or deletes it when that team already has one for
 * the connector or the owner has no Personal team.
 *
 * Run once: `npx convex run migrations:movePersonalConnectionsToTeams`
 * Then make `connectedAccountFields.teamId` required and delete this function.
 */
export const movePersonalConnectionsToTeams = internalMutation({
  args: {},
  returns: v.object({ moved: v.number(), deleted: v.number() }),
  handler: async (ctx) => {
    const rows = await readAllPages((cursor) =>
      pagedReader(ctx.db)
        .query("connectedAccounts")
        .paginate({ cursor, numItems: READ_PAGE_SIZE }),
    );
    let moved = 0;
    let deleted = 0;
    for (const row of rows) {
      if (row.teamId) continue;
      const personal = (
        await ctx.db
          .query("teams")
          .withIndex("by_created_by", (q) => q.eq("createdBy", row.userId))
          .take(50)
      ).find((team) => team.isPersonal === true);
      const taken = personal
        ? await ctx.db
            .query("connectedAccounts")
            .withIndex("by_team_and_provider", (q) =>
              q.eq("teamId", personal._id).eq("provider", row.provider),
            )
            .first()
        : null;
      if (!personal || taken) {
        await ctx.db.delete(row._id);
        deleted++;
        continue;
      }
      await ctx.db.patch(row._id, { teamId: personal._id });
      moved++;
    }
    console.log(
      `[migration] movePersonalConnectionsToTeams: moved ${moved}, deleted ${deleted}`,
    );
    return { moved, deleted };
  },
});
