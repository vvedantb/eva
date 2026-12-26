import { EVA_ENV_SOURCE_CMD } from "./evaEnvFile";
import type { SandboxExecOptions } from "./provider";

/** The user that Eva's shared scripts know from Vercel's image. */
export const SANDBOX_USER = "vercel-sandbox";

export function shellQuote(value: string): string {
  return `'${value.replace(/'/g, "'\\''")}'`;
}

/**
 * A command that root runs to give `cmd` what it gets on Vercel: the same user,
 * home, folder and variables, and one output stream.
 */
export function asSandboxUser(cmd: string, opts?: SandboxExecOptions): string {
  const script = [
    ...Object.entries(opts?.env ?? {}).map(
      ([key, value]) => `export ${key}=${shellQuote(value)}`,
    ),
    `cd ${shellQuote(opts?.cwd ?? "/vercel/sandbox")} || exit 1`,
    "exec 2>&1",
    `${EVA_ENV_SOURCE_CMD}; ${cmd}`,
  ].join("\n");
  return `sudo -H -u ${opts?.sudo ? "root" : SANDBOX_USER} bash -lc ${shellQuote(script)}`;
}

const NODE_VERSION = "v24.24.0";

/**
 * Turns a plain Ubuntu image into one that has Vercel's user, folders and Node.
 * As on Vercel, the user may install global npm packages: Eva's clone step does.
 */
export const PREPARE_IMAGE = [
  `id ${SANDBOX_USER} >/dev/null 2>&1 || useradd -m -s /bin/bash ${SANDBOX_USER}`,
  `echo '${SANDBOX_USER} ALL=(ALL) NOPASSWD:ALL' > /etc/sudoers.d/eva && chmod 440 /etc/sudoers.d/eva`,
  `install -d -o ${SANDBOX_USER} -g ${SANDBOX_USER} /vercel /vercel/sandbox /tmp/repo`,
  `command -v npm >/dev/null 2>&1 || { curl -fsSL --retry 3 https://nodejs.org/dist/${NODE_VERSION}/node-${NODE_VERSION}-linux-x64.tar.gz | tar -xz -C /usr/local --strip-components=1 --no-same-owner && command -v npm >/dev/null; }`,
  `NPM_DIR=$(cd / && sudo -H -u ${SANDBOX_USER} bash -lc "npm prefix -g") && mkdir -p "$NPM_DIR/lib/node_modules" "$NPM_DIR/bin" && chown -R ${SANDBOX_USER}: "$NPM_DIR/lib/node_modules" && chown ${SANDBOX_USER}: "$NPM_DIR/bin"`,
].join(" && ");

export const OPEN_DOCKER_SOCKET = [
  "for i in $(seq 1 40); do [ -S /var/run/docker.sock ] && docker info >/dev/null 2>&1 && break; sleep 0.5; done",
  "chmod 666 /var/run/docker.sock 2>/dev/null || true",
];

/** Mounts folders from `dataDir`, which the provider keeps, at every start. */
export function bindFolders(dataDir: string, folders: string[]): string[] {
  return [
    `for d in ${folders.join(" ")}; do`,
    '  mountpoint -q "$d" && continue',
    `  mkdir -p "$d" "${dataDir}$d"`,
    `  chown --reference="$d" "${dataDir}$d" && chmod --reference="$d" "${dataDir}$d"`,
    `  [ -e "${dataDir}$d/.eva-moved" ] || { cp -a "$d/." "${dataDir}$d/" && touch "${dataDir}$d/.eva-moved"; } || exit 1`,
    `  mount --bind "${dataDir}$d" "$d" || exit 1`,
    "done",
  ];
}
