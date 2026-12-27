import type { GenericDatabaseReader } from "convex/server";
import type { DataModel, Doc, Id } from "../_generated/dataModel";
import { findTeamEnvVarDoc } from "../_envVars/documentStore";
import { SMALL_SET_LIMIT } from "../_shared/readLimits";
import { getAIProviderAvailability } from "../_validators/aiModels";

/**
 * The team whose AI keys a repo's chats use. A computer's entry belongs to no team,
 * so that teammates cannot see it: its chats use the keys of the one of its owner's teams
 * that has them for the most AI providers.
 */
export async function teamForKeys(
  db: GenericDatabaseReader<DataModel>,
  repo: Pick<Doc<"githubRepos">, "teamId" | "computerId" | "connectedBy">,
): Promise<Id<"teams"> | undefined> {
  const { teamId, computerId, connectedBy } = repo;
  if (computerId === undefined || connectedBy === undefined) return teamId;
  const memberships = await db
    .query("teamMembers")
    .withIndex("by_user", (q) => q.eq("userId", connectedBy))
    .take(SMALL_SET_LIMIT);
  const teams = await Promise.all(
    memberships.map(async (membership) => {
      const keys = (await findTeamEnvVarDoc(db, membership.teamId))?.vars.map(({ key }) => key) ?? [];
      const providers = Object.values(getAIProviderAvailability(keys)).filter((available) => available);
      return { teamId: membership.teamId, providers: providers.length };
    }),
  );
  const [best] = teams.filter(({ providers }) => providers > 0).sort((a, b) => b.providers - a.providers);
  return best?.teamId;
}
