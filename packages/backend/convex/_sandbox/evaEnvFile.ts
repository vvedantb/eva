export const EVA_ENV_FILE = "/vercel/sandbox/.eva-env.sh";

export const RUNTIME_DIR = "/dev/shm/eva-runtime";
export const RUNTIME_ENV = `${RUNTIME_DIR}/env.sh`;
export const RUNTIME_ENV_LOADER = `if [ -f ${RUNTIME_ENV} ]; then . ${RUNTIME_ENV}; fi\n`;

export const EVA_ENV_SOURCE_CMD = `[ -f ${EVA_ENV_FILE} ] && . ${EVA_ENV_FILE}`;

/**
 * Corepack env every sandbox shell gets (session env file AND the seed script).
 *
 * DEFAULT_TO_LATEST=0: for a repo with no `packageManager` pin, Corepack
 * otherwise resolves npm's `latest` dist-tag (pnpm 12.3.4 as of Sept 2026)
 * whenever the shell has no Last Known Good file — session sandboxes never
 * run `corepack prepare`, so that is every session shell. A pnpm major
 * changes build-script policy (11+ dropped `onlyBuiltDependencies`), which
 * is how carepulse-ts lost its `supabase` CLI binary in Sept 2026 after its
 * own pin moved to pnpm 12. With it off, Corepack uses the LKG (the seed
 * activates pnpm@10.33.4) or its bundled default: the version only changes
 * when the repo pin or eva's toolchain changes, never when npm retags.
 * DOWNLOAD_PROMPT=0: non-interactive shells must never hang on the prompt.
 */
export const COREPACK_SANDBOX_ENV: Record<string, string> = {
  COREPACK_DEFAULT_TO_LATEST: "0",
  COREPACK_ENABLE_DOWNLOAD_PROMPT: "0",
};

export const CLAUDE_CLI_INSTALL_DIR = "/tmp/claude-cli";
export const CODEX_CLI_INSTALL_DIR = "/tmp/codex-cli";

export const AGENT_CLI_PATH_LINE = `export PATH="${CLAUDE_CLI_INSTALL_DIR}/bin:${CODEX_CLI_INSTALL_DIR}/bin:$PATH"\n`;

export function renderEvaEnvFile(env: Record<string, string>): string {
  return (
    Object.entries(env)
      .map(([k, v]) => `export ${k}='${v.replace(/'/g, "'\\''")}'`)
      .join("\n") + "\n"
  );
}

export function tmuxNewSessionWithEvaEnv(
  sessionName: string,
  cwd: string,
): string {
  return `tmux new-session -d -s ${sessionName} -c ${cwd} -- bash -c '${EVA_ENV_SOURCE_CMD}; exec bash -i'`;
}

const BASHRC_HOOKS = [
  { marker: "# eva-sandbox-env", line: EVA_ENV_SOURCE_CMD },
  { marker: "# eva-prompt", line: '[ -z "${PS1-}" ] || PS1="${PS1//\\\\u@\\\\h/eva}"' },
];

/**
 * Installs login + interactive hooks so new bash shells source sandbox env, and
 * so their prompt says "eva": the Linux user has Vercel's name on every
 * provider. Idempotent (marker-guarded for bashrc).
 *
 * Must stay valid when vercel exec runs `bash -lc "${SOURCE_ENV} ${cmd}"` —
 * never split `for …; do` across `;` joins (`do;` is a bash syntax error).
 */
export function ensureEvaEnvInteractiveHookScript(): string {
  const addHooks = BASHRC_HOOKS.map(
    ({ marker, line }) =>
      `grep -qF '${marker}' "$rc" 2>/dev/null || printf '%s\\n' '' '${marker}' '${line}' >> "$rc" 2>/dev/null || true`,
  ).join("; ");
  return [
    `printf '%s\\n' '${EVA_ENV_SOURCE_CMD}' | sudo tee /etc/profile.d/eva-sandbox-env.sh >/dev/null`,
    `sudo chmod 644 /etc/profile.d/eva-sandbox-env.sh`,
    `for rc in "$HOME/.bashrc" /home/eva/.bashrc /root/.bashrc; do ${addHooks}; done`,
  ].join("; ");
}
