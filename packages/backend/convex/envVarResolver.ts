import type { GenericActionCtx } from "convex/server";
import type { SweepPage } from "./_githubRepos/queries";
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
  VERCEL_KEYS,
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
  own: Record<string, string>,
  rootDirectory?: string,
): Promise<{
  credentialRepoId: Id<"githubRepos">;
  selected: VercelCredentialSelection;
}> {
  let credentialRepoId = repoId;
  const loaded = new Map([[repoId, Promise.resolve(own)]]);
  function varsFor(id: Id<"githubRepos">) {
    const vars = loaded.get(id) ?? resolveAllEnvVars(ctx, id, VERCEL_KEYS);
    loaded.set(id, vars);
    return vars;
  }
  let targetVars = own;

  if (!presentEnv(targetVars.VERCEL_PROJECT_ID) && rootDirectory === undefined) {
    const siblings = await loadSiblingRepoFields(ctx, repoId);
    credentialRepoId = await pickSnapshotCredentialRepoId(
      repoId,
      siblings,
      async (id) => {
        if (id === repoId) return false;
        const vars = await varsFor(id);
        return presentEnv(vars.VERCEL_PROJECT_ID) !== undefined;
      },
    );
    if (credentialRepoId !== repoId) {
      targetVars = await varsFor(credentialRepoId);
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
          .map(varsFor),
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
  const own = await resolveAllEnvVars(ctx, repoId, VERCEL_KEYS);
  const { selected } = await selectVercelCredentialsForRepo(ctx, repoId, own);
  if (!selected.ok) throw new Error(selected.message);
  const { token, teamId, projectId } = selected;
  return { token, teamId, projectId };
}

type SandboxApp = SweepPage["apps"][number];

export async function* visibleSandboxApps(ctx: GenericActionCtx<DataModel>) {
  let cursor: string | null = null;
  do {
    const page: SweepPage = await ctx.runQuery(internal.githubRepos.visibleSandboxApps, { cursor });
    yield* page.apps;
    cursor = page.next;
  } while (cursor !== null);
}

async function resolveSandboxAccess(
  ctx: GenericActionCtx<DataModel>,
  app: Id<"githubRepos"> | SandboxApp,
): Promise<{
  credentials: SandboxCredentials;
  credentialRepoId: Id<"githubRepos">;
}> {
  const repoId = typeof app === "string" ? app : app.repoId;
  const repo = typeof app === "string"
    ? await ctx.runQuery(internal.githubRepos.getSandboxSettings, { repoId })
    : app.settings;
  const own = await decryptCredentialMap(repo.entries);
  const { credentialRepoId, selected } = await selectVercelCredentialsForRepo(
    ctx, repoId, own, repo.rootDirectory,
  );
  const newOn = repo.sandboxProvider ?? DEFAULT_SANDBOX_PROVIDER;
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
      missing,
      computers: new ConvexComputerTransport(ctx),
      vcpus: sandboxVcpus(repo.sandboxSize),
    },
    credentialRepoId,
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
  const { missing } = access.credentials;
  if (missing !== null) return { ok: false, error: missing };
  return {
    ok: true,
    credentials: access.credentials,
    sandboxEnvVars: await resolveEnvVars(ctx, access.credentialRepoId),
  };
}

/**
 * Resolves the sandbox provider credentials (no full sandbox env map). Used
 * by paths that only call the provider for a sandbox that exists. A missing key
 * fails in the client, when a call needs it.
 */
export async function resolveSandboxCredentialsOnly(
  ctx: GenericActionCtx<DataModel>,
  app: Id<"githubRepos"> | SandboxApp,
): Promise<SandboxCredentials> {
  return (await resolveSandboxAccess(ctx, app)).credentials;
}

/**
 * Resolves the sandbox provider credentials for a repo, alongside the
 * sandbox-eligible env vars passed into the sandbox.
 *
 * `VERCEL_PROJECT_ID` always comes from the target app repo so eprocurement
 * never creates sandboxes under apps/web's Vercel project. A missing key fails
 * in the client, when a call needs it: a chat on its old provider or on a
 * person's computer still resumes.
 */
export async function resolveSandboxCredentials(
  ctx: GenericActionCtx<DataModel>,
  repoId: Id<"githubRepos">,
): Promise<{
  credentials: SandboxCredentials;
  sandboxEnvVars: Record<string, string>;
}> {
  const { credentials, credentialRepoId } = await resolveSandboxAccess(
    ctx,
    repoId,
  );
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
