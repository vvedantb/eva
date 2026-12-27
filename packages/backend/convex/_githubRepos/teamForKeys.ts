import type { GenericDatabaseReader } from "convex/server";
import type { DataModel, Doc, Id } from "../_generated/dataModel";
import { findTeamEnvVarDoc } from "../_envVars/documentStore";
import { SMALL_SET_LIMIT } from "../_shared/readLimits";
import { getAIProviderAvailability } from "../_validators/aiModels";

/**
 * The team whose AI keys a repo's chats use. A computer's entry belongs to no team,
 * so that teammates cannot see it: its chats use the keys of the first of its owner's
 * teams that has some.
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
  const keyed = await Promise.all(
    memberships.map(async (membership) => {
      const keys = (await findTeamEnvVarDoc(db, membership.teamId))?.vars.map(({ key }) => key) ?? [];
      return Object.values(getAIProviderAvailability(keys)).includes(true);
    }),
  );
  return memberships.find((_, index) => keyed[index])?.teamId;
}
