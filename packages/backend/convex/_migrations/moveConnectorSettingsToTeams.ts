import { v } from "convex/values";
import { internalMutation } from "../_generated/server";
import {
  pagedReader,
  READ_PAGE_SIZE,
  readAllPages,
} from "../_shared/readLimits";

/**
 * Moves each app's connector on/off and allow-writes choices to its team, and
 * keeps only the app's scope. The first app's choice wins when a team already
 * has none for that connector. Apps without a team lose the choice and use
 * the connector defaults.
 *
 * Run once: `npx convex run migrations:moveConnectorSettingsToTeams`
 * Then drop `enabled` and `allowWrites` from `repoConnectorSettingValidator`
 * and delete this function.
 */
export const moveConnectorSettingsToTeams = internalMutation({
  args: {},
  returns: v.object({ reposPatched: v.number(), teamsPatched: v.number() }),
  handler: async (ctx) => {
    const repos = await readAllPages((cursor) =>
      pagedReader(ctx.db)
        .query("githubRepos")
        .paginate({ cursor, numItems: READ_PAGE_SIZE }),
    );
    let reposPatched = 0;
    const patchedTeams = new Set<string>();
    for (const repo of repos) {
      const legacy = (repo.connectors ?? []).filter(
        (setting) =>
          setting.enabled !== undefined || setting.allowWrites !== undefined,
      );
      if (legacy.length === 0) continue;
      const team = repo.teamId ? await ctx.db.get(repo.teamId) : null;
      if (team) {
        const current = team.connectors ?? [];
        const added = legacy
          .filter(
            (setting) =>
              !current.some((existing) => existing.provider === setting.provider),
          )
          .map((setting) => ({
            provider: setting.provider,
            enabled: setting.enabled ?? true,
            allowWrites: setting.allowWrites,
          }));
        if (added.length > 0) {
          await ctx.db.patch(team._id, { connectors: [...current, ...added] });
          patchedTeams.add(team._id);
        }
      }
      await ctx.db.patch(repo._id, {
        connectors: (repo.connectors ?? []).map((setting) => ({
          provider: setting.provider,
          scope: setting.scope,
        })),
      });
      reposPatched++;
    }
    console.log(
      `[migration] moveConnectorSettingsToTeams: ${reposPatched} repos, ${patchedTeams.size} teams`,
    );
    return { reposPatched, teamsPatched: patchedTeams.size };
  },
});
