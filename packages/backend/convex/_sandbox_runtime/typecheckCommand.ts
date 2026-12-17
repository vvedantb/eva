import { PRIMARY_REPO_DIR } from "./workspaceLayout";

/** POSIX-safe single quotes for a sandbox `cd` path. */
export function shellSingleQuote(value: string): string {
  return `'${value.replace(/'/g, "'\\''")}'`;
}

/**
 * Bounded `tsc --noEmit` for implementation prompts. A directory without
 * `tsconfig.json` skips the check and exits 0. Tail-only output keeps
 * the agent context small; the 120s timeout is below the sandbox action cap.
 */
export function buildTypecheckCommand(rootDirectory: string): string {
  const typecheckDirectory = rootDirectory
    ? `${PRIMARY_REPO_DIR}/${rootDirectory}`
    : PRIMARY_REPO_DIR;
  return `cd ${shellSingleQuote(typecheckDirectory)} && if [ -f tsconfig.json ]; then { status=0; timeout --kill-after=10s 120s npx tsc --noEmit --pretty false > /tmp/eva-tsc.log 2>&1 || status=$?; tail -50 /tmp/eva-tsc.log; exit "$status"; }; else echo "No tsconfig.json here: typecheck skipped."; fi`;
}
