"use node";

import type { GenericActionCtx } from "convex/server";
import type { DataModel, Id } from "./_generated/dataModel";
import { internal } from "./_generated/api";
import { decryptCredentialMap } from "./_envVars/encryptedEntries";
import { getAIModelProvider } from "./validators";
import type { SandboxCredentials } from "./_sandbox/provider";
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

/** Resolves and decrypts all env vars (team + repo), including sandbox-excluded ones. Repo vars override team vars. */
export async function resolveAllEnvVars(
  ctx: GenericActionCtx<DataModel>,
  repoId: Id<"githubRepos">,
): Promise<Record<string, string>> {
  const [teamVars, repoVars] = await Promise.all([
    ctx
      .runQuery(internal.githubRepos.getTeamIdForRepo, { repoId })
      .then((teamId) =>
        teamId ? ctx.runQuery(internal.teamEnvVars.getAllInternal, { teamId }) : [],
      ),
    ctx.runQuery(internal.repoEnvVars.getAllInternal, { repoId }),
  ]);
  return {
    ...decryptCredentialMap(teamVars),
    ...decryptCredentialMap(repoVars),
  };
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
  return {
    ...decryptCredentialMap(teamVars),
    ...decryptCredentialMap(repoVars),
  };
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
    ? decryptCredentialMap(
        await ctx.runQuery(internal.teamEnvVars.getForSeed, { teamId }),
      )
    : {};
  const repoVars = decryptCredentialMap(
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

async function resolveSandboxVcpus(
  ctx: GenericActionCtx<DataModel>,
  repoId: Id<"githubRepos">,
): Promise<number> {
  const repo = await ctx.runQuery(internal.githubRepos.getInternal, {
    id: repoId,
  });
  return sandboxVcpus(repo?.sandboxSize);
}

async function resolveVercelCredentialsForRepo(
  ctx: GenericActionCtx<DataModel>,
  repoId: Id<"githubRepos">,
): Promise<Extract<SandboxCredentials, { kind: "vercel" }>> {
  const [{ selected }, vcpus] = await Promise.all([
    selectVercelCredentialsForRepo(ctx, repoId),
    resolveSandboxVcpus(ctx, repoId),
  ]);
  if (!selected.ok) {
    throw new Error(selected.message);
  }
  return {
    kind: "vercel",
    token: selected.token,
    teamId: selected.teamId,
    projectId: selected.projectId,
    vcpus,
  };
}

/**
 * Floo credentials when the repo selects Floo with `SANDBOX_PROVIDER=floo`,
 * or null when it does not. The API key comes from `FLOO_KEY` (the name
 * Floo's own tooling uses; `FLOO_API_KEY` is accepted too) and should be
 * flagged `sandboxExclude` so it never enters a sandbox. `FLOO_ORG_ID`
 * names the org for a personal key; an org key needs neither.
 */
async function resolveFlooCredentialsForRepo(
  ctx: GenericActionCtx<DataModel>,
  repoId: Id<"githubRepos">,
): Promise<
  | { selected: false }
  | { selected: true; ok: true; credentials: SandboxCredentials }
  | { selected: true; ok: false; error: string }
> {
  const [vars, vcpus] = await Promise.all([
    resolveAllEnvVars(ctx, repoId),
    resolveSandboxVcpus(ctx, repoId),
  ]);
  if (presentEnv(vars.SANDBOX_PROVIDER) !== "floo") {
    return { selected: false };
  }
  const apiKey = presentEnv(vars.FLOO_KEY) ?? presentEnv(vars.FLOO_API_KEY);
  if (!apiKey) {
    return {
      selected: true,
      ok: false,
      error:
        "SANDBOX_PROVIDER=floo but no Floo API key is set: add FLOO_KEY (flagged sandboxExclude) to the team or repo env vars.",
    };
  }
  return {
    selected: true,
    ok: true,
    credentials: {
      kind: "floo",
      apiKey,
      orgId: presentEnv(vars.FLOO_ORG_ID),
      vcpus,
    },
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
  const floo = await resolveFlooCredentialsForRepo(ctx, repoId);
  if (floo.selected) {
    if (!floo.ok) {
      return { ok: false, error: floo.error };
    }
    return {
      ok: true,
      credentials: floo.credentials,
      sandboxEnvVars: await resolveEnvVars(ctx, repoId),
    };
  }
  const [{ credentialRepoId, selected }, vcpus] = await Promise.all([
    selectVercelCredentialsForRepo(ctx, repoId),
    resolveSandboxVcpus(ctx, repoId),
  ]);
  if (!selected.ok) {
    return { ok: false, error: selected.message };
  }
  const sandboxEnvVars = await resolveEnvVars(ctx, credentialRepoId);
  return {
    ok: true,
    credentials: {
      kind: "vercel",
      token: selected.token,
      teamId: selected.teamId,
      projectId: selected.projectId,
      vcpus,
    },
    sandboxEnvVars,
  };
}

/**
 * Resolves the sandbox provider credentials (no full sandbox env map). Used
 * by kickoff/thaw paths that only need to call the provider SDK.
 */
export async function resolveSandboxCredentialsOnly(
  ctx: GenericActionCtx<DataModel>,
  repoId: Id<"githubRepos">,
): Promise<SandboxCredentials> {
  const floo = await resolveFlooCredentialsForRepo(ctx, repoId);
  if (floo.selected) {
    if (!floo.ok) {
      throw new Error(floo.error);
    }
    return floo.credentials;
  }
  return resolveVercelCredentialsForRepo(ctx, repoId);
}

/**
 * Vercel credentials only, for the Vercel-specific snapshot-retention jobs.
 * Repos on another provider have no Vercel snapshots to retain, so those
 * jobs keep resolving (and failing on missing Vercel env) as before.
 */
export async function resolveVercelSandboxCredentialsOnly(
  ctx: GenericActionCtx<DataModel>,
  repoId: Id<"githubRepos">,
): Promise<Extract<SandboxCredentials, { kind: "vercel" }>> {
  return resolveVercelCredentialsForRepo(ctx, repoId);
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
  return decryptCredentialMap(account.credentials);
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
