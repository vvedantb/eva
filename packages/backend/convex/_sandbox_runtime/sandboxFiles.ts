import type { SandboxHandle } from "../_sandbox/provider";
import { localCachePruneLines } from "../_sandbox/driveCache";
import { errorMessage } from "@vvedantb/server";

/**
 * Linux caps a single `execve` argument at MAX_ARG_STRLEN — 128 KB, and not
 * tunable. Every sandbox command ships as one `bash -lc '<payload>'` argument,
 * so anything interpolated into a command shares that one budget.
 *
 * The preview proxy script crossed it when the vendored html2canvas bundle
 * (~200 KB) was piped through a heredoc: every launch died with "failed to
 * start process: fork/exec /usr/bin/bash: argument list too long", surfacing as
 * "preview proxy failed to start on port 3000" and naming no cause.
 *
 * This ceiling sits far under 128 KB on purpose. Content anywhere near the real
 * limit belongs in a file, not an argument; the margin leaves room for the shell
 * wrapper, the env preamble, and the rest of the command.
 */
export const MAX_INLINE_EXEC_CONTENT_BYTES = 8 * 1024;

export const SWAP_FILE_PATH = "/swapfile";

const TARBALL_EXTRACT_FAILED = "tarball could not be extracted";

const DISK_FULL_FREE_MIB = 256;
const DISK_FULL_FREE_INODES = 1000;

const DISK_MARKER = "eva-disk:";

export const LOW_DISK_CLEANUP_MIB = 2048;

const EVA_TMP_LOGS = [
  "bg-*.log",
  "eva-*.log",
  "callback-debug.log",
  "run-design.raw.jsonl",
  "seedrun.log",
  "seed-install.log",
];

export function lowDiskCleanupLines(freeMibFn: string): string[] {
  const names = EVA_TMP_LOGS.map((name) => `-name '${name}'`).join(" -o ");
  return [
    "CLEANED=no",
    `if [ "$(${freeMibFn})" -lt ${LOW_DISK_CLEANUP_MIB} ] 2>/dev/null; then`,
    ...localCachePruneLines(),
    `  sudo find /tmp -maxdepth 1 -type f \\( ${names} \\) -size +64M -exec truncate -s 0 {} + 2>/dev/null || true`,
    "  CLEANED=yes",
    "fi",
  ];
}

export const SANDBOX_DISK_FULL_ADVICE =
  "Free space in the sandbox (for example build output, logs or local database data) and start it again.";

export function isDiskFullErrorText(text: string): boolean {
  return /\bENOSPC\b|no space left on device/i.test(text);
}

export class SandboxDiskFullError extends Error {
  readonly freeMib: number;
  readonly freeInodes: number;

  constructor(
    path: string,
    disk: { freeMib: number; freeInodes: number },
    cause: unknown,
  ) {
    super(
      `Sandbox disk is full (free=${disk.freeMib}MiB, free_inodes=${disk.freeInodes}): could not write ${path}. ${SANDBOX_DISK_FULL_ADVICE}`,
      { cause },
    );
    this.name = "SandboxDiskFullError";
    this.freeMib = disk.freeMib;
    this.freeInodes = disk.freeInodes;
  }
}

export function isTarballExtractError(error: unknown): boolean {
  return (
    error instanceof Error && error.message.includes(TARBALL_EXTRACT_FAILED)
  );
}

export function buildReclaimDiskScript(swapFile = SWAP_FILE_PATH): string {
  return [
    "set -u",
    `SWAP=${swapFile}`,
    "free_mib() { df -Pm / 2>/dev/null | awk 'NR==2 {print $4}'; }",
    "free_inodes() { df -Pi / 2>/dev/null | awk 'NR==2 {print $4}'; }",
    "BEFORE=$(free_mib)",
    "SWAPFILE=none",
    'if [ -f "$SWAP" ]; then',
    '  if swapon --show=NAME --noheadings 2>/dev/null | grep -qx "$SWAP"; then',
    "    SWAPFILE=active",
    "  else",
    '    sudo -n rm -f "$SWAP" >/dev/null 2>&1 || rm -f "$SWAP" >/dev/null 2>&1 || true',
    '    if [ -f "$SWAP" ]; then SWAPFILE=remove-failed; else SWAPFILE=removed; fi',
    "  fi",
    "fi",
    ...lowDiskCleanupLines("free_mib"),
    `echo "${DISK_MARKER} before_mib=\${BEFORE:--1} free_mib=$(free_mib) free_inodes=$(free_inodes) swapfile=\${SWAPFILE} cleaned=\${CLEANED}"`,
    "exit 0",
  ].join("\n");
}

export type DiskReclaimReport = {
  freeMib: number;
  freeInodes: number;
  status: string;
};

export function parseReclaimDiskOutput(output: string): DiskReclaimReport {
  const status =
    output
      .split("\n")
      .map((line) => line.trim())
      .findLast((line) => line.startsWith(DISK_MARKER)) ?? "";
  const field = (name: string): number => {
    const match = status.match(new RegExp(`\\b${name}=(\\d+)`));
    return match ? Number(match[1]) : -1;
  };
  return {
    freeMib: field("free_mib"),
    freeInodes: field("free_inodes"),
    status,
  };
}

export function isDiskFull(report: DiskReclaimReport): boolean {
  return (
    (report.freeMib >= 0 && report.freeMib < DISK_FULL_FREE_MIB) ||
    (report.freeInodes >= 0 && report.freeInodes < DISK_FULL_FREE_INODES)
  );
}

async function reclaimSandboxDisk(
  sandbox: SandboxHandle,
): Promise<DiskReclaimReport | null> {
  try {
    const result = await sandbox.exec(buildReclaimDiskScript(sandbox.swapFilePath), {
      cwd: "/",
      timeoutSeconds: 30,
    });
    const report = parseReclaimDiskOutput(result.output);
    console.log(
      `[sandbox] reclaimSandboxDisk on ${sandbox.id}: ${report.status || `no status (exit ${result.exitCode})`}`,
    );
    return report;
  } catch (error) {
    console.log(
      `[sandbox] reclaimSandboxDisk skipped on ${sandbox.id}: ${errorMessage(error)}`,
    );
    return null;
  }
}

export async function writeSandboxFile(
  sandbox: SandboxHandle,
  path: string,
  content: string | Uint8Array,
  opts: { executable?: boolean } = {},
): Promise<void> {
  try {
    await sandbox.writeFile(path, content);
  } catch (error) {
    if (!isTarballExtractError(error)) throw error;
    const report = await reclaimSandboxDisk(sandbox);
    try {
      await sandbox.writeFile(path, content);
    } catch (retryError) {
      if (report && isDiskFull(report)) {
        throw new SandboxDiskFullError(path, report, retryError);
      }
      throw retryError;
    }
  }
  if (opts.executable) {
    await sandbox.exec(`chmod +x ${JSON.stringify(path)}`, {
      timeoutSeconds: 10,
    });
  }
}
