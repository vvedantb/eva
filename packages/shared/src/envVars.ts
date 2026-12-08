/** One environment variable row (repo or team), as the env var lists read it. */
export type EnvVarRow = { key: string; value: string; sandboxExclude: boolean; seedOnly?: boolean };

/** Where a variable goes: every sandbox, snapshot seed runs only, or the platform only. */
export type EnvVarMode = "sandbox" | "seed" | "excluded";

export function envVarMode(row: EnvVarRow): EnvVarMode {
  if (!row.sandboxExclude) return "sandbox";
  return row.seedOnly ? "seed" : "excluded";
}

/** The mode a tap moves a variable to: sandbox → snapshot builds only → excluded → sandbox, as the web toggle. */
export function nextSandboxScope(row: EnvVarRow): { sandboxExclude: boolean; seedOnly: boolean } {
  if (!row.sandboxExclude) return { sandboxExclude: true, seedOnly: true };
  if (row.seedOnly) return { sandboxExclude: true, seedOnly: false };
  return { sandboxExclude: false, seedOnly: false };
}

/** A variable's mode in words, as the web toggle's title. */
export const ENV_VAR_MODE_LABELS: Record<EnvVarMode, string> = {
  sandbox: "Included in sandbox",
  seed: "Snapshot builds only",
  excluded: "Excluded from sandbox",
};

/** The env var lists' three groups, each sorted by key: in sandboxes, snapshot builds only, excluded. */
export function groupEnvVars<Row extends EnvVarRow>(rows: readonly Row[]): { sandbox: Row[]; seed: Row[]; excluded: Row[] } {
  const byKey = (a: Row, b: Row) => a.key.localeCompare(b.key);
  return {
    sandbox: rows.filter((row) => envVarMode(row) === "sandbox").sort(byKey),
    seed: rows.filter((row) => envVarMode(row) === "seed").sort(byKey),
    excluded: rows.filter((row) => envVarMode(row) === "excluded").sort(byKey),
  };
}

/** Where an agent's env var request saves, e.g. "repo env vars" or "acme/api repo env vars" when it targets another repo. */
export function envVarRequestDestination(request: { scope: "repo" | "team"; otherRepo?: string }): string {
  return request.otherRepo === undefined ? `${request.scope} env vars` : `${request.otherRepo} ${request.scope} env vars`;
}

/** The env var page's line for each scope, web and phone. */
export const ENV_VAR_SCOPE_DESCRIPTIONS = {
  repo: "Repo variables injected into this repository's sandboxes. Use known slots for agent credentials.",
  team: "Team variables inherited by every codebase. Use known slots for shared agent credentials.",
};
