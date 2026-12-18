import { PRIMARY_REPO_DIR } from "./workspaceLayout";

export function shellSingleQuote(value: string): string {
  return `'${value.replace(/'/g, "'\\''")}'`;
}

export function buildTypecheckCommand(rootDirectory: string): string {
  const typecheckDirectory = rootDirectory
    ? `${PRIMARY_REPO_DIR}/${rootDirectory}`
    : PRIMARY_REPO_DIR;
  return `cd ${shellSingleQuote(typecheckDirectory)} && if [ -f tsconfig.json ]; then { status=0; timeout --kill-after=10s 120s npx tsc --noEmit --pretty false > /tmp/eva-tsc.log 2>&1 || status=$?; tail -50 /tmp/eva-tsc.log; exit "$status"; }; else echo "No tsconfig.json here: typecheck skipped."; fi`;
}
