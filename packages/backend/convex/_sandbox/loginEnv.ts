import type { SessionOwner } from "../_sessions/owner";
import {
  CLAUDE_AUTH_ENV_KEYS,
  CODEX_AUTH_ENV_KEYS,
  CODEX_CONFIG_ENV_KEYS,
  CURSOR_AUTH_ENV_KEYS,
  OPENCODE_AUTH_ENV_KEYS,
} from "../_validators/aiModels";

const EVERY_AGENT = [
  ...CLAUDE_AUTH_ENV_KEYS,
  ...CODEX_AUTH_ENV_KEYS,
  ...CODEX_CONFIG_ENV_KEYS,
  ...OPENCODE_AUTH_ENV_KEYS,
  ...CURSOR_AUTH_ENV_KEYS,
];

/**
 * The only env vars that a sandbox without a repo gets: what its agent needs to
 * sign in. No secrets of an app. Manager Ave runs only Claude, and its users need no
 * access to the repo that its keys come from, so it gets no other key.
 */
export function loginEnv(
  env: Record<string, string>,
  ownerKind: SessionOwner["kind"] | undefined,
): Record<string, string> {
  const keys = ownerKind === "ave" ? CLAUDE_AUTH_ENV_KEYS : EVERY_AGENT;
  return Object.fromEntries(
    keys.flatMap((key) => (env[key] === undefined ? [] : [[key, env[key]]])),
  );
}
