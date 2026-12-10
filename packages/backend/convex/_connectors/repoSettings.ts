import { v } from "convex/values";
import { internalQuery } from "../_generated/server";
import { repoConnectorSettingValidator } from "../validators";

export const getRepoConnectorSettings = internalQuery({
  args: { repoId: v.id("githubRepos") },
  returns: v.array(repoConnectorSettingValidator),
  handler: async (ctx, args) =>
    (await ctx.db.get(args.repoId))?.connectors ?? [],
});
