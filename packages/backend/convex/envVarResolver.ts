import type { GenericActionCtx } from "convex/server";
import type { DataModel, Id } from "./_generated/dataModel";
import { internal } from "./_generated/api";
import { decryptCredentialMap } from "./_envVars/encryptedEntries";
import { getAIModelProvider } from "./validators";
import type {
  SandboxCredentials,
  VercelCredentials,
} from "./_sandbox/provider";
import { BOAT_API_KEY_VAR, selectBoatApiKey } from "./_envVars/boatCredentials";
import { sandboxVcpus } from "@eva/shared";
import {
  presentEnv,
  selectVercelCredentials,
  type VercelCredentialSelection,
} from "./_envVars/vercelCredentials";
import {
  pickSnapshotCredentialRepoId,
  type AppRepoPickFields,
} from "./_githubRepos/sandboxRepoPick";

/**
 * Resolves and decrypts all env vars (team + repo), including sandbox-excluded ones. Repo vars override team vars.
 * With `keys`, decrypts only those.
 */
export async function resolveAllEnvVars(
  ctx: Pick<GenericActionCtx<DataModel>, "runQuery">,
  repoId: Id<"githubRepos">,
  keys?: readonly string[],
): Promise<Record<string, string>> {
  const [teamVars, repoVars] = await Promise.all([
    ctx
      .runQuery(internal.githubRepos.getTeamIdForRepo, { repoId })
      .then((teamId) =>
        teamId ? ctx.runQuery(internal.teamEnvVars.getAllInternal, { teamId }) : [],
      ),
    ctx.runQuery(internal.repoEnvVars.getAllInternal, { repoId }),
  ]);
  const stored = [...teamVars, ...repoVars];
  return await decryptCredentialMap(
    keys ? stored.filter((entry) => keys.includes(entry.key)) : stored,
  );
}

/** Resolves and decrypts sandbox-eligible env vars (team + repo). Repo vars override team vars. */
export async function resolveEnvVars(
  ctx: GenericActionCtx<DataModel>,
  repoId: Id<"githubRepos">,
): Promise<Record<string, string>> {
  const [teamVars, repoVars] = await Promise.all([
    ctx
      .runQuery(internal.githubRepos.getTeamIdForRepo, { repoId })
      .then((teamId) =>
        teamId ? ctx.runQuery(internal.teamEnvVars.getForSandbox, { teamId }) : [],
      ),
    ctx.runQuery(internal.repoEnvVars.getForSandbox, { repoId }),
  ]);
  return await decryptCredentialMap([...teamVars, ...repoVars]);
}

/**
 * Decrypted seed-only env vars (team + repo, repo wins). Only the snapshot
 * seed run receives these; session sandboxes never do.
 */
export async function resolveSeedOnlyEnvVars(
  ctx: GenericActionCtx<DataModel>,
  repoId: Id<"githubRepos">,
): Promise<Record<string, string>> {
  const teamId = await ctx.runQuery(internal.githubRepos.getTeamIdForRepo, {
    repoId,
  });
  const teamVars = teamId
    ? await decryptCredentialMap(
        await ctx.runQuery(internal.teamEnvVars.getForSeed, { teamId }),
      )
    : {};
  const repoVars = await decryptCredentialMap(
    await ctx.runQuery(internal.repoEnvVars.getForSeed, { repoId }),
  );
  return { ...teamVars, ...repoVars };
}

async function listMonorepoRepoIds(
  ctx: GenericActionCtx<DataModel>,
  repoId: Id<"githubRepos">,
): Promise<Array<Id<"githubRepos">>> {
  const siblingIds = await ctx.runQuery(
    internal.githubRepos.listSiblingRepoIds,
    { repoId },
  );
  if (siblingIds.length === 0) return [repoId];
  return [repoId, ...siblingIds.filter((id) => id !== repoId)];
}

async function loadSiblingRepoFields(
  ctx: GenericActionCtx<DataModel>,
  repoId: Id<"githubRepos">,
): Promise<Array<AppRepoPickFields & { _id: Id<"githubRepos"> }>> {
  const repoIds = await listMonorepoRepoIds(ctx, repoId);
  const docs = await Promise.all(
    repoIds.map((id) => ctx.runQuery(internal.githubRepos.getInternal, { id })),
  );
  return docs.filter((doc) => doc !== null);
}

async function selectVercelCredentialsForRepo(
  ctx: GenericActionCtx<DataModel>,
  repoId: Id<"githubRepos">,
): Promise<{
  credentialRepoId: Id<"githubRepos">;
  selected: VercelCredentialSelection;
}> {
  let credentialRepoId = repoId;
  let targetVars = await resolveAllEnvVars(ctx, repoId);

  if (!presentEnv(targetVars.VERCEL_PROJECT_ID)) {
    const siblings = await loadSiblingRepoFields(ctx, repoId);
    credentialRepoId = await pickSnapshotCredentialRepoId(
      repoId,
      siblings,
      async (id) => {
        if (id === repoId) return false;
        const vars = await resolveAllEnvVars(ctx, id);
        return presentEnv(vars.VERCEL_PROJECT_ID) !== undefined;
      },
    );
    if (credentialRepoId !== repoId) {
      targetVars = await resolveAllEnvVars(ctx, credentialRepoId);
    }
  }

  const siblingVarsList: Array<Record<string, string>> = [];
  if (
    !presentEnv(targetVars.VERCEL_TOKEN) ||
    !presentEnv(targetVars.VERCEL_TEAM_ID)
  ) {
    const repoIds = await listMonorepoRepoIds(ctx, credentialRepoId);
    siblingVarsList.push(
      ...(await Promise.all(
        repoIds
          .filter((siblingId) => siblingId !== credentialRepoId)
          .map((siblingId) => resolveAllEnvVars(ctx, siblingId)),
      )),
    );
  }

  return {
    credentialRepoId,
    selected: selectVercelCredentials(targetVars, siblingVarsList),
  };
}

async function selectBoatApiKeyForRepo(
  ctx: GenericActionCtx<DataModel>,
  repoId: Id<"githubRepos">,
): Promise<string | undefined> {
  const repoIds = await listMonorepoRepoIds(ctx, repoId);
  const [targetVars = {}, ...siblingVars] = await Promise.all(
    repoIds.map((id) => resolveAllEnvVars(ctx, id)),
  );
  return selectBoatApiKey(targetVars, siblingVars);
}

async function selectCredentialsForRepo(
  ctx: GenericActionCtx<DataModel>,
  repoId: Id<"githubRepos">,
): Promise<
  | {
      ok: true;
      credentials: SandboxCredentials;
      credentialRepoId: Id<"githubRepos">;
    }
  | { ok: false; error: string }
> {
  const [repo, { credentialRepoId, selected }, apiKey] = await Promise.all([
    ctx.runQuery(internal.githubRepos.getInternal, { id: repoId }),
    selectVercelCredentialsForRepo(ctx, repoId),
    selectBoatApiKeyForRepo(ctx, repoId),
  ]);
  const vcpus = sandboxVcpus(repo?.sandboxSize);
  const boat = apiKey ? { apiKey, vcpus } : undefined;
  const vercel = selected.ok
    ? {
        token: selected.token,
        teamId: selected.teamId,
        projectId: selected.projectId,
        vcpus,
      }
    : undefined;

  if (repo?.sandboxProvider === "boat") {
    if (!boat) {
      return {
        ok: false,
        error: `Boat is this repo's sandbox provider, but ${BOAT_API_KEY_VAR} is not set on the repo or its team.`,
      };
    }
    return {
      ok: true,
      credentials: { preferred: "boat", boat, vercel },
      credentialRepoId: vercel ? credentialRepoId : repoId,
    };
  }
  if (!vercel) {
    return { ok: false, error: selected.ok ? "" : selected.message };
  }
  return {
    ok: true,
    credentials: { preferred: "vercel", vercel, boat },
    credentialRepoId,
  };
}

/**
 * Same as resolveSandboxCredentials, but missing provider env is a returned
 * error instead of a throw (so snapshot create does not log Uncaught Error).
 */
export async function tryResolveSandboxCredentials(
  ctx: GenericActionCtx<DataModel>,
  repoId: Id<"githubRepos">,
): Promise<
  | {
      ok: true;
      credentials: SandboxCredentials;
      sandboxEnvVars: Record<string, string>;
    }
  | { ok: false; error: string }
> {
  const selected = await selectCredentialsForRepo(ctx, repoId);
  if (!selected.ok) return selected;
  const sandboxEnvVars = await resolveEnvVars(ctx, selected.credentialRepoId);
  return { ok: true, credentials: selected.credentials, sandboxEnvVars };
}

/**
 * Resolves the sandbox provider credentials (no full sandbox env map). Used
 * by kickoff/thaw paths that only need to call the provider API.
 */
export async function resolveSandboxCredentialsOnly(
  ctx: GenericActionCtx<DataModel>,
  repoId: Id<"githubRepos">,
): Promise<SandboxCredentials> {
  const selected = await selectCredentialsForRepo(ctx, repoId);
  if (!selected.ok) throw new Error(selected.error);
  return selected.credentials;
}

/**
 * Vercel credentials alone, for the Vercel-only sweeps that call
 * `@vercel/sandbox` directly. Null when the repo has none (a Boat-only repo).
 */
export async function resolveVercelCredentialsOnly(
  ctx: GenericActionCtx<DataModel>,
  repoId: Id<"githubRepos">,
): Promise<Omit<VercelCredentials, "vcpus"> | null> {
  const { selected } = await selectVercelCredentialsForRepo(ctx, repoId);
  if (!selected.ok) return null;
  return {
    token: selected.token,
    teamId: selected.teamId,
    projectId: selected.projectId,
  };
}

/**
 * Resolves the sandbox provider credentials for a repo, alongside the
 * sandbox-eligible env vars passed into the sandbox.
 *
 * `VERCEL_PROJECT_ID` always comes from the target app repo so eprocurement
 * never creates sandboxes under apps/web's Vercel project.
 */
export async function resolveSandboxCredentials(
  ctx: GenericActionCtx<DataModel>,
  repoId: Id<"githubRepos">,
): Promise<{
  credentials: SandboxCredentials;
  sandboxEnvVars: Record<string, string>;
}> {
  const resolved = await tryResolveSandboxCredentials(ctx, repoId);
  if (!resolved.ok) {
    throw new Error(resolved.error);
  }
  return {
    credentials: resolved.credentials,
    sandboxEnvVars: resolved.sandboxEnvVars,
  };
}

/**
 * Resolves the decrypted credential env vars for an entity owner's selected
 * provider account, used to override the shared team credential at launch.
 *
 * Explicit selections fail closed when the account is unavailable or does not
 * match the model. Silently falling back would attribute a turn to one account
 * while actually spending another account's quota.
 */
export async function resolveProviderAccountCredentials(
  ctx: GenericActionCtx<DataModel>,
  accountId: Id<"userProviderAccounts">,
  ownerUserId: Id<"users">,
  model: string | undefined,
): Promise<Record<string, string>> {
  const account = await ctx.runQuery(
    internal.userProviderAccounts.getForLaunchInternal,
    { accountId, ownerUserId },
  );
  if (!account) {
    throw new Error("Selected provider account is no longer available");
  }
  const modelProvider = getAIModelProvider(model);
  if (account.provider !== modelProvider) {
    throw new Error("Selected provider account does not support this model");
  }
  try {
    await ctx.runMutation(internal.userProviderAccounts.recordUsageInternal, {
      accountId,
      userId: ownerUserId,
    });
  } catch (error) {
    console.warn(
      `[env] resolveProviderAccountCredentials: could not record usage of account ${accountId}`,
      error,
    );
  }
  return await decryptCredentialMap(account.credentials);
}

/**
 * Returns the credential revision used in a warm daemon's identity. Updating
 * credentials on the same account id therefore rotates the daemon too.
 */
export async function resolveProviderAccountCredentialRevision(
  ctx: GenericActionCtx<DataModel>,
  accountId: Id<"userProviderAccounts">,
  ownerUserId: Id<"users">,
  model: string | undefined,
): Promise<number> {
  const account = await ctx.runQuery(
    internal.userProviderAccounts.getForLaunchInternal,
    { accountId, ownerUserId },
  );
  if (!account) {
    throw new Error("Selected provider account is no longer available");
  }
  if (account.provider !== getAIModelProvider(model)) {
    throw new Error("Selected provider account does not support this model");
  }
  return account.updatedAt;
}
