import type { JsonValue } from "./types.js";
import { isJsonObject } from "./jsonGuards.js";

export type LinkedRepo = {
  owner: string;
  name: string;
  path: string;
  branchName: string;
  baseBranch: string;
};

function isLinkedRepo(value: JsonValue): value is LinkedRepo {
  if (!isJsonObject(value)) {
    return false;
  }
  return (
    typeof value.owner === "string" &&
    typeof value.name === "string" &&
    typeof value.path === "string" &&
    typeof value.branchName === "string" &&
    typeof value.baseBranch === "string"
  );
}

export function parseLinkedReposEnv(raw: string | undefined): LinkedRepo[] {
  if (!raw) return [];
  let parsed: JsonValue;
  try {
    parsed = JSON.parse(raw);
  } catch {
    console.error(
      "EVA_LINKED_REPOS: invalid JSON — ignoring, running single-repo",
    );
    return [];
  }
  if (!Array.isArray(parsed)) {
    console.error(
      "EVA_LINKED_REPOS: unexpected shape — ignoring, running single-repo",
    );
    return [];
  }
  const repos: LinkedRepo[] = [];
  for (const entry of parsed) {
    if (!isLinkedRepo(entry)) {
      console.error(
        "EVA_LINKED_REPOS: unexpected shape — ignoring, running single-repo",
      );
      return [];
    }
    repos.push(entry);
  }
  return repos;
}

export function resolveAgentCwd(
  workDir: string,
  workspaceRoot: string | null,
  useRoot: boolean,
): string {
  return useRoot && workspaceRoot ? workspaceRoot : workDir;
}
