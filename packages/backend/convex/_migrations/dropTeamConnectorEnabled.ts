import { v } from "convex/values";
import { internalMutation } from "../_generated/server";
import {
  pagedReader,
  READ_PAGE_SIZE,
  readAllPages,
} from "../_shared/readLimits";

/**
 * Connectors are on whenever agents have a sign-in or key, so teams keep only
 * `allowWrites`. Drops `enabled` and the rows left with nothing to say.
 *
 * Run once: `npx convex run migrations:dropTeamConnectorEnabled`
 * Then drop `enabled` from `teamConnectorSettingValidator` and delete this function.
 */
export const dropTeamConnectorEnabled = internalMutation({
  args: {},
  returns: v.object({ teamsPatched: v.number() }),
  handler: async (ctx) => {
    const teams = await readAllPages((cursor) =>
      pagedReader(ctx.db)
        .query("teams")
        .paginate({ cursor, numItems: READ_PAGE_SIZE }),
    );
    let teamsPatched = 0;
    for (const team of teams) {
      if (!team.connectors?.some((setting) => setting.enabled !== undefined)) {
        continue;
      }
      const connectors = team.connectors.flatMap((setting) =>
        setting.allowWrites === undefined
          ? []
          : [{ provider: setting.provider, allowWrites: setting.allowWrites }],
      );
      await ctx.db.patch(team._id, {
        connectors: connectors.length > 0 ? connectors : undefined,
      });
      teamsPatched++;
    }
    console.log(`[migration] dropTeamConnectorEnabled: ${teamsPatched} teams`);
    return { teamsPatched };
  },
});
