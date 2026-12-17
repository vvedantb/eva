"use node";

import { randomToken, requiredEnv } from "@vvedantb/server";
import type { GenericActionCtx } from "convex/server";
import { internal } from "../_generated/api";
import type { DataModel } from "../_generated/dataModel";
import type { SandboxHandle } from "../_sandbox/provider";
import { execHandle, LEGACY_WORKSPACE_DIR, WORKSPACE_DIR } from "./helpers";
import { RUNTIME_DIR } from "../_sandbox/vercelEnvFile";
import { writeSandboxFile } from "./sandboxFiles";
import { resolvePublicConvexSiteUrl } from "../_env/publicConvexUrls";

const HELPER_SCRIPT_PATH = "/home/eva/.local/bin/git-credential-eva";
const HELPER_CONFIG_DIR = RUNTIME_DIR;
export const HELPER_CONFIG_PATH = `${HELPER_CONFIG_DIR}/git-credentials.env`;

export async function prepareRuntimeDirectory(sandbox: SandboxHandle) {
  await execHandle(
    sandbox,
    `test "$(stat -f -c %T /dev/shm)" = tmpfs && umask 077 && mkdir -p ${RUNTIME_DIR} && test ! -L ${RUNTIME_DIR} && chmod 700 ${RUNTIME_DIR}`,
    10,
    "/",
  );
}

export const HELPER_SCRIPT = `#!/usr/bin/env bash
set -u

if [ "\${1:-}" != "get" ]; then
  cat >/dev/null 2>&1 || true
  exit 0
fi

REQ_HOST=""
REQ_PATH=""
while IFS= read -r LINE; do
  case "$LINE" in
    host=*) REQ_HOST="\${LINE#host=}" ;;
    path=*) REQ_PATH="\${LINE#path=}" ;;
  esac
done

# We only hold GitHub credentials; staying silent lets git try its other helpers.
case "$REQ_HOST" in
  ""|github.com|github.com:*) ;;
  *) exit 0 ;;
esac

# Repo names cannot contain anything outside this set, so dropping the rest
# keeps the request path safe whatever quoting the body below uses.
REQ_PATH=$(printf '%s' "$REQ_PATH" | tr -cd 'A-Za-z0-9._/-')

CONFIG_FILE="${HELPER_CONFIG_PATH}"
if [ ! -f "$CONFIG_FILE" ]; then
  echo "git-credential-eva: missing $CONFIG_FILE" >&2
  exit 1
fi

# shellcheck disable=SC1090
. "$CONFIG_FILE"

if [ -z "\${EVA_SANDBOX_SECRET:-}" ] || [ -z "\${CONVEX_SITE_URL:-}" ]; then
  echo "git-credential-eva: incomplete config in $CONFIG_FILE" >&2
  exit 1
fi

# A multi-repo session's linked repos can live under a different GitHub App
# installation than the primary, so the cache is keyed by the repository path
# git supplied — a cache hit for one repo must never serve another repo's
# token. "home" covers the no-path case (old baked helper scripts).
CACHE_KEY=$(printf '%s' "\${REQ_PATH:-home}" | cksum | cut -d' ' -f1)
CACHE_FILE="${RUNTIME_DIR}/git-cred-cache-$CACHE_KEY"
# The backend can hand out a token that is already up to 59 minutes old (the
# GitHub App client caches it), so the cache runs to the token's own expiry
# minus this margin — never a fixed TTL from fetch time, which served dead
# tokens and failed pushes with "Invalid username or token".
EXPIRY_MARGIN_SECONDS=300
NOW=$(date +%s)

if [ -f "$CACHE_FILE" ]; then
  CACHE_EXPIRES=$(head -n1 "$CACHE_FILE" 2>/dev/null || printf 0)
  case "$CACHE_EXPIRES" in ''|*[!0-9]*) CACHE_EXPIRES=0 ;; esac
  if [ "$NOW" -lt "$((CACHE_EXPIRES - EXPIRY_MARGIN_SECONDS))" ]; then
    CACHED_TOKEN=$(tail -n +2 "$CACHE_FILE")
    if [ -n "$CACHED_TOKEN" ]; then
      printf 'username=x-access-token\\npassword=%s\\n' "$CACHED_TOKEN"
      exit 0
    fi
  fi
fi

if [ -n "$REQ_PATH" ]; then
  REQ_BODY=$(jq -cn --arg p "$REQ_PATH" '{path:$p}')
else
  REQ_BODY='{}'
fi

RESPONSE=$(curl -fsSL -X POST \\
  -H "Authorization: Bearer $EVA_SANDBOX_SECRET" \\
  -H "Content-Type: application/json" \\
  --data "$REQ_BODY" \\
  "$CONVEX_SITE_URL/api/git-credentials") || {
    echo "git-credential-eva: token fetch failed (no access?)" >&2
    exit 1
  }

TOKEN=$(printf '%s' "$RESPONSE" | jq -r '.token // empty')
if [ -z "$TOKEN" ]; then
  echo "git-credential-eva: empty token in response" >&2
  exit 1
fi

# A response without expiresAt (older backend) is not cached at all.
EXPIRES_AT=$(printf '%s' "$RESPONSE" | jq -r '.expiresAt // 0 | floor')
if [ "$NOW" -lt "$((EXPIRES_AT - EXPIRY_MARGIN_SECONDS))" ]; then
  umask 077
  printf '%s\\n%s\\n' "$EXPIRES_AT" "$TOKEN" > "$CACHE_FILE"
fi

printf 'username=x-access-token\\npassword=%s\\n' "$TOKEN"
`;

const GH_SHIM_PATH = "/home/eva/.local/bin/gh";

/**
 * `gh` reads `GH_TOKEN` before any other credential, and the sandbox env
 * holds an installation token minted once at start-up that GitHub expires
 * after an hour. This shim sits ahead of the real `gh` on `PATH` and asks
 * `git-credential-eva` (git's on-demand source) for the token on each call,
 * keyed by the `--repo` flag or the current checkout's origin so a linked
 * repo gets its own installation's token. If the helper fails, the env token
 * is used as before.
 */
export const GH_SHIM_SCRIPT = `#!/usr/bin/env bash
SELF=$(readlink -f "$0")
REAL_GH=""
while IFS= read -r CANDIDATE; do
  if [ "$(readlink -f "$CANDIDATE")" != "$SELF" ]; then
    REAL_GH="$CANDIDATE"
    break
  fi
done < <(type -ap gh)
if [ -z "$REAL_GH" ]; then
  echo "gh: command not found" >&2
  exit 127
fi

REPO=""
PREV=""
for ARG in "$@"; do
  case "$PREV" in -R|--repo) REPO="$ARG" ;; esac
  case "$ARG" in --repo=*) REPO="\${ARG#--repo=}" ;; esac
  PREV="$ARG"
done
if [ -z "$REPO" ]; then
  REPO=$(git remote get-url origin 2>/dev/null || true)
fi
REPO="\${REPO#*github.com[:/]}"
case "$REPO" in */*) ;; *) REPO="" ;; esac

TOKEN=$(
  {
    printf 'protocol=https\\nhost=github.com\\n'
    if [ -n "$REPO" ]; then printf 'path=%s\\n' "$REPO"; fi
    printf '\\n'
  } | "${HELPER_SCRIPT_PATH}" get 2>/dev/null | sed -n 's/^password=//p'
)
if [ -n "$TOKEN" ]; then
  export GH_TOKEN="$TOKEN" GITHUB_TOKEN="$TOKEN"
fi
exec "$REAL_GH" "$@"
`;

function resolveConvexSiteUrl(): string {
  return (
    resolvePublicConvexSiteUrl(process.env) ??
    requiredEnv("CONVEX_CLOUD_URL").replace(".convex.cloud", ".convex.site")
  );
}

/**
 * Installs the eva git credential helper inside the sandbox and binds it
 * to a fresh per-sandbox bearer secret stored in `sandboxGitCredentials`. After
 * this runs, the sandbox can run `git fetch`/`git push` against
 * `https://github.com/...` without any token in the URL — the helper mints a
 * fresh installation token on demand via the eva backend.
 *
 * `homeRepo` is the repository the sandbox was created for. It is pinned on the
 * credential row so the backend can grant the home token to sandboxes bound to
 * no eva entity (seed-prep, ephemeral automation runs) — see
 * `sandboxGitCredentials.resolveCredentialRequest`.
 *
 * Idempotent: re-running rotates the secret and re-writes the helper script.
 *
 * `extraInstallationIds` covers a multi-repo session's linked repos: each may
 * belong to a different GitHub App installation than the primary, and the
 * sandbox's credential row must allow-list all of them (see
 * `gitCredentialsPath.ts`) or `/api/git-credentials` refuses to mint a token
 * for the linked repo's path.
 */
export async function ensureGitCredentialHelper(
  ctx: GenericActionCtx<DataModel>,
  sandbox: SandboxHandle,
  installationId: number,
  homeRepo: { owner: string; name: string },
  extraInstallationIds: number[] = [],
): Promise<void> {
  await prepareRuntimeDirectory(sandbox);
  const secret = randomToken(32, "hex");
  const siteUrl = resolveConvexSiteUrl();
  const envFileContent = `EVA_SANDBOX_SECRET=${secret}\nCONVEX_SITE_URL=${siteUrl}\n`;

  await Promise.all([
    ctx.runMutation(internal.sandboxGitCredentials.upsertForSandbox, {
      sandboxId: sandbox.id,
      installationId,
      installationIds: Array.from(
        new Set([installationId, ...extraInstallationIds]),
      ),
      secret,
      repoOwner: homeRepo.owner,
      repoName: homeRepo.name,
    }),
    writeSandboxFile(sandbox, HELPER_SCRIPT_PATH, HELPER_SCRIPT),
    writeSandboxFile(sandbox, HELPER_CONFIG_PATH, envFileContent),
    writeSandboxFile(sandbox, GH_SHIM_PATH, GH_SHIM_SCRIPT),
  ]);

  // `remote.origin.url` (e.g. `https://x-access-token:ghs_xxx@github.com/...`).
  const repoCleanupSteps = [WORKSPACE_DIR, LEGACY_WORKSPACE_DIR].flatMap((dir) => [
    `if [ -f ${dir}/.git/config ]; then sed -i -E 's|(https?://)[^@/[:space:]]+:[^@/[:space:]]+@github\\.com/|\\1github.com/|g' ${dir}/.git/config; fi`,
    `if [ -d ${dir}/.git ]; then git -C ${dir} config --unset-all http.https://github.com/.extraheader 2>/dev/null || true; fi`,
  ]);

  await execHandle(
    sandbox,
    [
      `mkdir -p ${HELPER_CONFIG_DIR}`,
      `chmod 700 ${HELPER_CONFIG_DIR}`,
      `chmod 600 ${HELPER_CONFIG_PATH}`,
      `chmod 755 ${HELPER_SCRIPT_PATH} ${GH_SHIM_PATH}`,
      `rm -f /home/eva/.config/eva/git-credentials.env /tmp/git-cred-cache /tmp/git-cred-cache-* ${RUNTIME_DIR}/git-cred-cache-*`,
      `git config --global --unset-all http.https://github.com/.extraheader 2>/dev/null || true`,
      `git config --global credential.useHttpPath true`,
      `git config --global --unset-all credential.helper 2>/dev/null || true`,
      `git config --global --add credential.helper ''`,
      `git config --global --add credential.helper ${HELPER_SCRIPT_PATH}`,
      `git config --global --replace-all credential.https://github.com.helper ${HELPER_SCRIPT_PATH}`,
      `git config --global credential.https://github.com.useHttpPath true`,
      `git config --global pull.rebase true`,
      ...repoCleanupSteps,
    ].join(" && "),
    20,
  );
}

/**
 * Best-effort teardown of a sandbox eva created and no longer wants: delete
 * the VM, then the credential-helper row keyed by its id (no-op if absent).
 */
export async function deleteSandboxAndCredentials(
  ctx: GenericActionCtx<DataModel>,
  sandbox: SandboxHandle,
): Promise<void> {
  try {
    await sandbox.delete();
  } catch {}
  await ctx.runMutation(internal.sandboxGitCredentials.deleteBySandboxId, {
    sandboxId: sandbox.id,
  });
}
