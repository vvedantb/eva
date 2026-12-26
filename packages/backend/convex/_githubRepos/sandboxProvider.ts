import { v } from "convex/values";
import {
  DEFAULT_SANDBOX_PROVIDER,
  SANDBOX_PROVIDER_OPTIONS,
  type SandboxProviderKind,
} from "@eva/shared";
import type { GenericDatabaseReader } from "convex/server";
import type { DataModel, Doc } from "../_generated/dataModel";
import { authMutation, authQuery, getRepoWithAccess } from "../functions";
import { findRepoEnvVarDoc, findTeamEnvVarDoc } from "../_envVars/documentStore";
import { findSnapshotForRepo } from "../_repoSnapshots/config";
import { startManualBuild } from "../_repoSnapshots/builds";
import { sandboxProviderValidator } from "../validators";

async function findUsableProviders(
  db: GenericDatabaseReader<DataModel>,
  repo: Doc<"githubRepos">,
): Promise<SandboxProviderKind[]> {
  const [own, team] = await Promise.all([
    findRepoEnvVarDoc(db, repo._id),
    repo.teamId ? findTeamEnvVarDoc(db, repo.teamId) : null,
  ]);
  const keys = new Set(
    [...(own?.vars ?? []), ...(team?.vars ?? [])].map(({ key }) => key),
  );
  return SANDBOX_PROVIDER_OPTIONS.filter(
    ({ envKey }) => envKey === undefined || keys.has(envKey),
  ).map(({ value }) => value);
}

/** The providers this app has a key for. */
export const listUsableSandboxProviders = authQuery({
  args: { repoId: v.id("githubRepos") },
  returns: v.array(sandboxProviderValidator),
  handler: async (ctx, { repoId }) =>
    await findUsableProviders(
      ctx.db,
      await getRepoWithAccess(ctx.db, repoId, ctx.userId),
    ),
});

/**
 * Moves the app's new sandboxes to `provider` and rebuilds its snapshot there.
 * Sandboxes that exist stay where they are.
 */
export const setSandboxProvider = authMutation({
  args: {
    repoId: v.id("githubRepos"),
    provider: sandboxProviderValidator,
  },
  returns: v.null(),
  handler: async (ctx, { repoId, provider }) => {
    const repo = await getRepoWithAccess(ctx.db, repoId, ctx.userId);
    if (provider === (repo.sandboxProvider ?? DEFAULT_SANDBOX_PROVIDER)) {
      return null;
    }
    if (!(await findUsableProviders(ctx.db, repo)).includes(provider)) {
      const option = SANDBOX_PROVIDER_OPTIONS.find(
        ({ value }) => value === provider,
      );
      throw new Error(`Set ${option?.envKey} on this app or its team first`);
    }
    await ctx.db.patch(repoId, { sandboxProvider: provider });
    const snapshot = await findSnapshotForRepo(ctx.db, repoId);
    if (snapshot) await startManualBuild(ctx, snapshot, repoId, "replace");
    return null;
  },
});
