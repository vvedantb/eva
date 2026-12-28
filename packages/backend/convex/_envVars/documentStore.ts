import { SANDBOX_PROVIDER_OPTIONS } from "@eva/shared";
import type { GenericDatabaseReader } from "convex/server";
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
