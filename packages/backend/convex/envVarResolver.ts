import type { GenericActionCtx } from "convex/server";
import type { DataModel, Id } from "./_generated/dataModel";
import { internal } from "./_generated/api";
import { decryptCredentialMap } from "./_envVars/encryptedEntries";
import { getAIModelProvider } from "./validators";
import type {
  SandboxCredentials,
  SandboxProviderCredentials,
} from "./_sandbox/provider";
import { ConvexComputerTransport } from "./_computers/transport";
import { missingProviderMessage } from "./_sandbox/sandboxRef";
import { DEFAULT_SANDBOX_PROVIDER, sandboxVcpus } from "@eva/shared";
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

export async function resolveVercelCredentialsForRepo(
  ctx: GenericActionCtx<DataModel>,
  repoId: Id<"githubRepos">,
): Promise<{ token: string; teamId: string; projectId: string }> {
  const { selected } = await selectVercelCredentialsForRepo(ctx, repoId);
  if (!selected.ok) throw new Error(selected.message);
  const { token, teamId, projectId } = selected;
  return { token, teamId, projectId };
}

async function resolveSandboxAccess(
  ctx: GenericActionCtx<DataModel>,
  repoId: Id<"githubRepos">,
): Promise<{
  credentials: SandboxCredentials;
  credentialRepoId: Id<"githubRepos">;
  missing: string | null;
}> {
  const [{ credentialRepoId, selected }, repo, own] = await Promise.all([
    selectVercelCredentialsForRepo(ctx, repoId),
    ctx.runQuery(internal.githubRepos.getInternal, { id: repoId }),
    resolveAllEnvVars(ctx, repoId, ["AGENT37_API_KEY", "BOAT_API_KEY"]),
  ]);
  const newOn = repo?.sandboxProvider ?? DEFAULT_SANDBOX_PROVIDER;
  const agent37Key = presentEnv(own.AGENT37_API_KEY);
  const boatKey = presentEnv(own.BOAT_API_KEY);
  const available: SandboxProviderCredentials[] = [];
  if (selected.ok) {
    const { token, teamId, projectId } = selected;
    available.push({ kind: "vercel", token, teamId, projectId });
  }
  if (agent37Key) available.push({ kind: "agent37", apiKey: agent37Key });
  if (boatKey) available.push({ kind: "boat", apiKey: boatKey });
  const missing = available.some(({ kind }) => kind === newOn)
    ? null
    : newOn === "vercel" && !selected.ok
      ? selected.message
      : missingProviderMessage(newOn);
  return {
    credentials: {
      newOn,
      available,
      computers: new ConvexComputerTransport(ctx),
      vcpus: sandboxVcpus(repo?.sandboxSize),
    },
    credentialRepoId,
    missing,
  };
}

/**
 * Same as resolveSandboxCredentials, but missing provider keys are a returned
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
  const access = await resolveSandboxAccess(ctx, repoId);
  if (access.missing !== null) return { ok: false, error: access.missing };
  return {
    ok: true,
    credentials: access.credentials,
    sandboxEnvVars: await resolveEnvVars(ctx, access.credentialRepoId),
  };
}

/**
 * Resolves the sandbox provider credentials (no full sandbox env map). Used
 * by paths that only call the provider for a sandbox that exists, so one
 * usable key is enough.
 */
export async function resolveSandboxCredentialsOnly(
  ctx: GenericActionCtx<DataModel>,
  repoId: Id<"githubRepos">,
): Promise<SandboxCredentials> {
  const { credentials, missing } = await resolveSandboxAccess(ctx, repoId);
  if (missing !== null && credentials.available.length === 0) {
    throw new Error(missing);
  }
  return credentials;
}

/**
 * Resolves the sandbox provider credentials for a repo, alongside the
 * sandbox-eligible env vars passed into the sandbox.
 *
 * `VERCEL_PROJECT_ID` always comes from the target app repo so eprocurement
 * never creates sandboxes under apps/web's Vercel project. One usable key is
 * enough, so an existing chat resumes on its old provider; a create on a
 * provider without a key fails in the client.
 */
export async function resolveSandboxCredentials(
  ctx: GenericActionCtx<DataModel>,
  repoId: Id<"githubRepos">,
): Promise<{
  credentials: SandboxCredentials;
  sandboxEnvVars: Record<string, string>;
}> {
  const { credentials, missing, credentialRepoId } = await resolveSandboxAccess(
    ctx,
    repoId,
  );
  if (missing !== null && credentials.available.length === 0) {
    throw new Error(missing);
  }
  return {
    credentials,
    sandboxEnvVars: await resolveEnvVars(ctx, credentialRepoId),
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
