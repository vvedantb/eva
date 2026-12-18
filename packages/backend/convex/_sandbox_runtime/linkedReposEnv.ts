import { WORKSPACE_ROOT } from "./workspaceLayout";

export type LinkedRepoEnvRow = {
  owner: string;
  name: string;
  path: string;
  branchName: string;
  baseBranch: string;
};

export function buildLinkedReposEnv(
  rows: LinkedRepoEnvRow[],
): Record<string, string> {
  if (rows.length === 0) return {};
  return {
    EVA_WORKSPACE_ROOT: WORKSPACE_ROOT,
    EVA_LINKED_REPOS: JSON.stringify(
      rows.map((row) => ({
        owner: row.owner,
        name: row.name,
        path: row.path,
        branchName: row.branchName,
        baseBranch: row.baseBranch,
      })),
    ),
  };
}
