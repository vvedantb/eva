import { SANDBOX_PROVIDER_OPTIONS } from "@eva/shared";
import type { GenericDatabaseReader } from "convex/server";
import type { DatabaseWriter } from "../_generated/server";
import { VERCEL_KEYS } from "./vercelCredentials";
import { PROVIDER_PRIMARY_AUTH_KEY } from "../_validators/aiModels";
import { usageLimitProviderValidator } from "../_validators/enums";
import type { DataModel, Id } from "../_generated/dataModel";

export const MASKED_ENV_VAR_VALUE = "••••••";

export function findRepoEnvVarDoc(
  db: GenericDatabaseReader<DataModel>,
  repoId: Id<"githubRepos">,
) {
  return db
    .query("repoEnvVars")
    .withIndex("by_repo", (q) => q.eq("repoId", repoId))
    .first();
}

export function findTeamEnvVarDoc(
  db: GenericDatabaseReader<DataModel>,
  teamId: Id<"teams">,
) {
  return db
    .query("teamEnvVars")
    .withIndex("by_team", (q) => q.eq("teamId", teamId))
    .first();
}

export type EnvVarEntry = {
  key: string;
  value: string;
  sandboxExclude?: boolean;
  seedOnly?: boolean;
};

export function isSandboxProviderKey(key: string): boolean {
  return SANDBOX_PROVIDER_OPTIONS.some(({ envKey }) => envKey === key);
}

type SandboxOwner = Id<"githubRepos"> | Id<"teams">;

function providerEntries(vars: EnvVarEntry[]) {
  return vars.filter(({ key }) => VERCEL_KEYS.includes(key) || isSandboxProviderKey(key))
    .map(({ key, value }) => ({ key, value }));
}

function providerRow(db: GenericDatabaseReader<DataModel>, ownerId: SandboxOwner) {
  return db.query("sandboxProviderVars").withIndex("by_owner", q => q.eq("ownerId", ownerId)).unique();
}

const USAGE_TOKEN_KEY = PROVIDER_PRIMARY_AUTH_KEY[usageLimitProviderValidator.value];
export const POSTGRES_REPLICA_ENV_KEY = "POSTGRES_READ_REPLICA_URL";
export const SUPABASE_TOKEN_ENV_KEY = "SUPABASE_ACCESS_TOKEN";

/** Keep provider ciphertext and only presence flags for usage and MCP discovery. */
export async function syncProviderVars(db: DatabaseWriter, ownerId: SandboxOwner, vars: EnvVarEntry[]) {
  const row = await providerRow(db, ownerId);
  const entries = providerEntries(vars);
  const keys = new Set(vars.map(entry => entry.key));
  const flags = {
    hasUsageToken: keys.has(USAGE_TOKEN_KEY),
    hasPostgresReplica: keys.has(POSTGRES_REPLICA_ENV_KEY),
    hasSupabaseToken: keys.has(SUPABASE_TOKEN_ENV_KEY),
  };
  if (!row) {
    await db.insert("sandboxProviderVars", { ownerId, entries, ...flags });
  } else if (flags.hasUsageToken !== row.hasUsageToken || flags.hasPostgresReplica !== row.hasPostgresReplica ||
    flags.hasSupabaseToken !== row.hasSupabaseToken || entries.length !== row.entries.length ||
    entries.some(({ key, value }, i) => row.entries[i].key !== key || row.entries[i].value !== value)) {
    await db.patch(row._id, { entries, ...flags });
  }
}

export async function clearProviderVars(db: DatabaseWriter, ownerId: SandboxOwner) {
  const row = await providerRow(db, ownerId);
  if (row) await db.delete(row._id);
}

async function originalVars(db: GenericDatabaseReader<DataModel>, ownerId: SandboxOwner) {
  const repoId = db.normalizeId("githubRepos", ownerId);
  const teamId = db.normalizeId("teams", ownerId);
  const doc = repoId ? await findRepoEnvVarDoc(db, repoId) : teamId ? await findTeamEnvVarDoc(db, teamId) : null;
  return doc?.vars ?? [];
}

export async function hasEnvKey(db: GenericDatabaseReader<DataModel>, ownerId: SandboxOwner, key: string) {
  const flag = key === USAGE_TOKEN_KEY ? "hasUsageToken"
    : key === POSTGRES_REPLICA_ENV_KEY ? "hasPostgresReplica"
    : key === SUPABASE_TOKEN_ENV_KEY ? "hasSupabaseToken" : null;
  if (flag) {
    const present = (await providerRow(db, ownerId))?.[flag];
    if (present !== undefined) return present;
  }
  return (await originalVars(db, ownerId)).some(entry => entry.key === key);
}

export function hasUsageToken(db: GenericDatabaseReader<DataModel>, ownerId: SandboxOwner) {
  return hasEnvKey(db, ownerId, USAGE_TOKEN_KEY);
}

/** Pre-backfill environments use the original document, with identical key selection. */
export async function sandboxProviderVars(db: GenericDatabaseReader<DataModel>, ownerId: SandboxOwner) {
  const row = await providerRow(db, ownerId);
  return row?.entries ?? providerEntries(await originalVars(db, ownerId));
}

/**
 * Adds or replaces one entry. A sandbox provider's key controls every sandbox
 * in its account, so it stays out of sandboxes until someone allows it there.
 */
export function upsertEnvVarEntry(
  vars: EnvVarEntry[],
  entry: EnvVarEntry,
): EnvVarEntry[] {
  const existing = vars.find((candidate) => candidate.key === entry.key);
  const next = vars.filter((candidate) => candidate.key !== entry.key);
  const keepSeedOnly =
    existing?.seedOnly === true && entry.sandboxExclude === true;
  if (keepSeedOnly) next.push({ ...entry, seedOnly: true });
  else if (isSandboxProviderKey(entry.key)) {
    next.push({
      ...entry,
      sandboxExclude:
        entry.sandboxExclude || (existing?.sandboxExclude ?? true),
    });
  } else next.push(entry);
  return next;
}

export function removeEnvVarEntry(
  vars: EnvVarEntry[],
  key: string,
): EnvVarEntry[] {
  return vars.filter((entry) => entry.key !== key);
}

export function toggleEnvVarSandboxExclude(
  vars: EnvVarEntry[],
  key: string,
  sandboxExclude: boolean,
  seedOnly = false,
): EnvVarEntry[] {
  return vars.map((entry) => {
    if (entry.key !== key) return entry;
    const base = { key: entry.key, value: entry.value };
    return seedOnly
      ? { ...base, sandboxExclude: true, seedOnly: true }
      : { ...base, sandboxExclude };
  });
}

export function maskEnvVarEntries(vars: EnvVarEntry[]): Array<{
  key: string;
  value: string;
  sandboxExclude: boolean;
  seedOnly: boolean;
}> {
  return vars.map((entry) => ({
    key: entry.key,
    value: MASKED_ENV_VAR_VALUE,
    sandboxExclude: entry.sandboxExclude ?? false,
    seedOnly: entry.seedOnly ?? false,
  }));
}

export function sandboxEligibleEnvVars(
  vars: EnvVarEntry[],
): Array<{ key: string; value: string }> {
  return vars
    .filter((entry) => !entry.sandboxExclude)
    .map((entry) => ({ key: entry.key, value: entry.value }));
}

export function seedOnlyEnvVars(
  vars: EnvVarEntry[],
): Array<{ key: string; value: string }> {
  return vars
    .filter((entry) => entry.seedOnly === true)
    .map((entry) => ({ key: entry.key, value: entry.value }));
}
