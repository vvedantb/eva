/** A name that a shell accepts for an environment variable. */
export const ENV_VAR_NAME = /^[A-Za-z_][A-Za-z0-9_]{0,127}$/;

export type EnvVarRow = { key: string; value: string; sandboxExclude: boolean; seedOnly?: boolean };

export type EnvVarMode = "sandbox" | "seed" | "excluded";

export function envVarMode(row: EnvVarRow): EnvVarMode {
  if (!row.sandboxExclude) return "sandbox";
  return row.seedOnly ? "seed" : "excluded";
}

export function nextSandboxScope(row: EnvVarRow): { sandboxExclude: boolean; seedOnly: boolean } {
  if (!row.sandboxExclude) return { sandboxExclude: true, seedOnly: true };
  if (row.seedOnly) return { sandboxExclude: true, seedOnly: false };
  return { sandboxExclude: false, seedOnly: false };
}

export const ENV_VAR_MODE_LABELS: Record<EnvVarMode, string> = {
  sandbox: "Included in sandbox",
  seed: "Snapshot builds only",
  excluded: "Excluded from sandbox",
};

export function groupEnvVars<Row extends EnvVarRow>(rows: readonly Row[]): { sandbox: Row[]; seed: Row[]; excluded: Row[] } {
  const byKey = (a: Row, b: Row) => a.key.localeCompare(b.key);
  return {
    sandbox: rows.filter((row) => envVarMode(row) === "sandbox").sort(byKey),
    seed: rows.filter((row) => envVarMode(row) === "seed").sort(byKey),
    excluded: rows.filter((row) => envVarMode(row) === "excluded").sort(byKey),
  };
}

export function envVarRequestDestination(request: { scope: "repo" | "team"; otherRepo?: string }): string {
  return request.otherRepo === undefined ? `${request.scope} env vars` : `${request.otherRepo} ${request.scope} env vars`;
}

export const ENV_VAR_SCOPE_DESCRIPTIONS = {
  repo: "Repo variables injected into this repository's sandboxes. Use known slots for agent credentials.",
  team: "Team variables inherited by every codebase. Use known slots for shared agent credentials.",
};
