"use node";

import { z } from "zod";
import type { SandboxHandle } from "../_sandbox/provider";
import {
  ensureDockerDaemon,
  execHandle,
  bootstrapVercelDocker,
  PREFER_OOM_KILL_LINE,
  workspaceDirShell,
} from "./helpers";
import { writeSandboxFile } from "./sandboxFiles";
import { ensureSwapFile } from "./swap";
import { EVA_ENV_SOURCE_CMD } from "../_sandbox/vercelEnvFile";
import { buildFreePortLines } from "./httpReadyProbe";
import { errorMessage } from "@vvedantb/server";

const SUPABASE_DUMP_PATH =
  "/home/eva/.eva-snapshot-state/supabase-db-web.pg_dump.sql.gz";
const SUPABASE_RESTORE_MARKER = "/tmp/.eva-supabase-db-web-restored";

function packageDirShell(rootDir: string, baseDir: string): string {
  return rootDir ? `${baseDir}/${rootDir}` : baseDir;
}

export async function detectPackageManager(
  sandbox: SandboxHandle,
  rootDir = "",
  baseDir: string = workspaceDirShell(),
): Promise<string> {
  const dir = packageDirShell(rootDir, baseDir);
  const detection = (
    await execHandle(
      sandbox,
      [
        `if [ -f ${dir}/pnpm-lock.yaml ] || [ -f ${baseDir}/pnpm-lock.yaml ]; then echo pnpm;`,
        `elif [ -f ${dir}/yarn.lock ] || [ -f ${baseDir}/yarn.lock ]; then echo yarn;`,
        `elif grep -q '"packageManager"[[:space:]]*:[[:space:]]*"pnpm@' ${dir}/package.json ${baseDir}/package.json 2>/dev/null; then echo pnpm;`,
        `elif grep -q 'workspace:' ${dir}/package.json ${baseDir}/package.json 2>/dev/null; then echo pnpm;`,
        `else echo npm; fi`,
      ].join(" "),
      5,
    )
  ).trim();
  if (detection === "pnpm") return "pnpm";
  if (detection === "yarn") return "yarn";
  return "npm";
}

export async function detectPythonManifest(
  sandbox: SandboxHandle,
  baseDir: string = workspaceDirShell(),
): Promise<"requirements" | "pyproject" | null> {
  const detection = (
    await execHandle(
      sandbox,
      [
        `if [ -f ${baseDir}/requirements.txt ]; then echo requirements;`,
        `elif [ -f ${baseDir}/pyproject.toml ]; then echo pyproject;`,
        `else echo none; fi`,
      ].join(" "),
      5,
    )
  ).trim();
  if (detection === "requirements") return "requirements";
  if (detection === "pyproject") return "pyproject";
  return null;
}

const PIP_INSTALL_TIMEOUT_SECONDS = 900;

export async function installPythonDependenciesBestEffort(
  sandbox: SandboxHandle,
  baseDir: string = workspaceDirShell(),
): Promise<{ attempted: boolean; ok: boolean }> {
  const kind = await detectPythonManifest(sandbox, baseDir);
  if (!kind) return { attempted: false, ok: true };
  const pipArgs = kind === "requirements" ? "-r requirements.txt" : "-e .";
  try {
    await execHandle(
      sandbox,
      `cd ${baseDir} && (python3 -m pip install --user --break-system-packages ${pipArgs} || python3 -m pip install --user ${pipArgs})`,
      PIP_INSTALL_TIMEOUT_SECONDS,
    );
    return { attempted: true, ok: true };
  } catch {
    return { attempted: true, ok: false };
  }
}

const packageJsonSchema = z
  .object({
    scripts: z.record(z.string(), z.string()).catch({}),
    dependencies: z.record(z.string(), z.string()).catch({}),
    devDependencies: z.record(z.string(), z.string()).catch({}),
  })
  .catch({ scripts: {}, dependencies: {}, devDependencies: {} });

const FRAMEWORK_DEFAULT_PORTS: Record<string, number> = {
  next: 3000,
  nuxt: 3000,
  vite: 5173,
  "@angular/core": 4200,
};

export async function detectDevPort(
  sandbox: SandboxHandle,
  rootDir: string,
): Promise<number> {
  const dir = packageDirShell(rootDir, workspaceDirShell());
  try {
    const raw = await execHandle(
      sandbox,
      `cat ${dir}/package.json 2>/dev/null || echo "{}"`,
      5,
    );
    const pkg = packageJsonSchema.parse(JSON.parse(raw));

    const devScript = pkg.scripts.dev ?? "";
    const portMatch = devScript.match(/(?:--port|--p|-p|PORT=)\s*(\d+)/);
    if (portMatch?.[1]) {
      return parseInt(portMatch[1], 10);
    }

    const allDeps = { ...pkg.dependencies, ...pkg.devDependencies };
    for (const [framework, port] of Object.entries(FRAMEWORK_DEFAULT_PORTS)) {
      if (framework in allDeps) return port;
    }
  } catch {
  }
  return 3000;
}

export async function startSessionServices(
  sandbox: SandboxHandle,
  rootDir: string,
  overrides?: { devPort?: number; devCommand?: string },
): Promise<{ port: number; devCommand: string; restoreError?: string }> {
  const command = overrides?.devCommand;
  const [restoreError, port, pm] = await Promise.all([
    restoreSeededRuntimeState(sandbox),
    overrides?.devPort ?? detectDevPort(sandbox, rootDir),
    command?.trim() ? null : detectPackageManager(sandbox, rootDir),
  ]);

  if (pm === null) {
    return {
      port,
      devCommand: `cd ${workspaceDirShell()} && HOSTNAME=0.0.0.0 PORT=${port} ${command}`,
      restoreError,
    };
  }

  const dir = packageDirShell(rootDir, workspaceDirShell());
  const devCommand = `cd ${dir} && HOSTNAME=0.0.0.0 PORT=${port} ${pm} run dev`;
  return { port, devCommand, restoreError };
}

export async function restoreSeededRuntimeState(
  sandbox: SandboxHandle,
): Promise<string | undefined> {
  try {
    await execHandle(sandbox, `test -f ${SUPABASE_DUMP_PATH}`, 5);
  } catch {
    return;
  }

  try {
    await execHandle(sandbox, `test -f ${SUPABASE_RESTORE_MARKER}`, 5);
    return;
  } catch {
  }

  const dockerReady =
    (await ensureDockerDaemon(sandbox)) ||
    (await bootstrapVercelDocker(sandbox));
  if (!dockerReady) {
    console.log(
      `[sandbox] restoreSeededRuntimeState: docker unavailable on ${sandbox.id}, skipping supabase dump restore (startup commands will bootstrap)`,
    );
    return;
  }
  try {
    await restoreSeededSupabaseDump(sandbox);
    return undefined;
  } catch (error) {
    const message = errorMessage(error);
    console.warn(
      `[sandbox] restoreSeededRuntimeState: supabase dump restore failed on ${sandbox.id}; continuing so the dev server still launches: ${message}`,
    );
    return message;
  }
}

async function restoreSeededSupabaseDump(
  sandbox: SandboxHandle,
): Promise<void> {
  await execHandle(
    sandbox,
    [
      "set -e",
      "set -o pipefail",
      "cd /tmp/repo",
      "if docker ps --filter name=supabase_db_web --filter status=running -q | grep -q .; then",
      '  echo "supabase_db_web already running"',
      "elif docker ps -a --filter name=supabase_db_web -q | grep -q . && docker start supabase_db_web >/dev/null 2>&1; then",
      '  echo "started existing supabase_db_web"',
      "else",
      "  docker ps -aq --filter name=supabase | xargs -r docker rm -f",
      "  pnpm start-db",
      "fi",
      "for i in $(seq 1 240); do",
      "  if docker exec supabase_db_web pg_isready -U postgres >/dev/null 2>&1; then break; fi",
      "  sleep 1",
      "done",
      "docker exec supabase_db_web pg_isready -U postgres >/dev/null 2>&1",
      'table_count=$(docker exec supabase_db_web psql -U postgres -d postgres -tAc "SELECT count(*) FROM pg_tables WHERE schemaname = \'public\'" | tr -d "[:space:]")',
      'if [ "${table_count:-0}" -gt 0 ]; then',
      '  echo "public schema already has tables; skipping seeded dump restore"',
      `  touch ${SUPABASE_RESTORE_MARKER}`,
      "else",
      `  docker exec supabase_db_web psql -U postgres -d postgres -v ON_ERROR_STOP=1 -c "DO \\$\\$ DECLARE tables text; BEGIN SELECT string_agg(format('%I.%I', schemaname, tablename), ', ') INTO tables FROM pg_tables WHERE schemaname = 'public'; IF tables IS NOT NULL THEN EXECUTE 'TRUNCATE TABLE ' || tables || ' CASCADE'; END IF; END \\$\\$;" >/tmp/eva-supabase-db-web-truncate.log 2>&1 || { tail -120 /tmp/eva-supabase-db-web-truncate.log; exit 1; }`,
      `  gzip -dc ${SUPABASE_DUMP_PATH} | docker exec -i supabase_db_web psql -U postgres -d postgres -v ON_ERROR_STOP=1 >/tmp/eva-supabase-db-web-restore.log 2>&1 || { tail -120 /tmp/eva-supabase-db-web-restore.log; exit 1; }`,
      `  touch ${SUPABASE_RESTORE_MARKER}`,
      '  echo "restored supabase_db_web from seeded snapshot dump"',
      "fi",
    ].join("\n"),
    600,
  );
}

const DEVSERVER_LOCK = "/tmp/eva-devserver.lock";
const DEVSERVER_LAST_LAUNCH = "/tmp/eva-devserver-last-launch";
const DEVSERVER_RELAUNCH_COOLDOWN_SECONDS = 20;

export async function launchDevServerInBackground(
  sandbox: SandboxHandle,
  devCommand: string,
  port: number,
): Promise<void> {
  const launchState = (
    await execHandle(
      sandbox,
      [
        `LOCK=${DEVSERVER_LOCK}`,
        `LAST=${DEVSERVER_LAST_LAUNCH}`,
        'pid=$(cat "$LOCK" 2>/dev/null || true)',
        'if [ -n "$pid" ] && kill -0 "$pid" 2>/dev/null; then echo active; exit 0; fi',
        "now=$(date +%s)",
        'last=$(cat "$LAST" 2>/dev/null || echo 0)',
        `if [ $((now - last)) -lt ${DEVSERVER_RELAUNCH_COOLDOWN_SECONDS} ]; then echo recent; exit 0; fi`,
        'echo "$now" > "$LAST"',
        "echo launch",
      ].join("; "),
      5,
      "/",
    )
  ).trim();
  if (launchState !== "launch") {
    return;
  }

  await ensureSwapFile(sandbox);

  const script = [
    "#!/usr/bin/env bash",
    "set -euo pipefail",
    PREFER_OOM_KILL_LINE,
    EVA_ENV_SOURCE_CMD,
    `WORKSPACE_DIR=${workspaceDirShell()}`,
    'cd "$WORKSPACE_DIR"',
    'export INIT_CWD="$WORKSPACE_DIR"',
    `LOCK=${DEVSERVER_LOCK}`,
    'if [ -f "$LOCK" ]; then',
    '  oldpid=$(cat "$LOCK" 2>/dev/null || true)',
    '  if [ -n "$oldpid" ] && kill -0 "$oldpid" 2>/dev/null; then',
    "    exit 0",
    "  fi",
    "fi",
    ...buildFreePortLines(port),
    'echo $$ > "$LOCK"',
    "trap 'rm -f \"$LOCK\"' EXIT",
    'export NODE_OPTIONS="--max-old-space-size=6144${NODE_OPTIONS:+ $NODE_OPTIONS}"',
    devCommand,
  ].join("\n");
  await writeSandboxFile(sandbox, "/tmp/eva-launch-devserver.sh", script);
  await sandbox.execDetached(
    "chmod +x /tmp/eva-launch-devserver.sh && /tmp/eva-launch-devserver.sh >> /tmp/devserver.log 2>&1",
    { timeoutSeconds: 15 },
  );
  console.log(
    `[sandbox] launchDevServerInBackground: launched on ${sandbox.id} port=${port}`,
  );
}
