import { CLAUDE_AUTH_ENV_KEYS } from "../_validators/aiModels";

/**
 * The only env vars a Manager Ave sandbox gets from its repo and team: the
 * Claude auth key, so a turn on the Team credential can run. No repo secrets.
 */
export function aveSandboxEnv(
  env: Record<string, string>,
): Record<string, string> {
  return Object.fromEntries(
    CLAUDE_AUTH_ENV_KEYS.flatMap((key) =>
      env[key] === undefined ? [] : [[key, env[key]]],
    ),
  );
}
