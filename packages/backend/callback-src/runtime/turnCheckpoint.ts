import { isEvaOwnedBranch } from "@eva/shared/branchPublish";
import { ENTITY_ID_FIELD, REPO_CHECKOUT_DIRS, RUN_ID } from "../config.js";
import type { JsonObject } from "../types.js";
import { readGitHeadSha } from "../utils.js";
import { isReadOnlyCheckout, readCurrentBranch } from "./gitExec.js";

type RepoSha = { path: string; sha: string };

let turnStartSha = "";
let turnStartShas: RepoSha[] = [];

function readAllRepoShas(): RepoSha[] {
  const shas: RepoSha[] = [];
  for (const path of REPO_CHECKOUT_DIRS) {
    const sha = readGitHeadSha(path);
    if (sha === "") continue;
    shas.push({ path, sha });
  }
  return shas;
}

export function beginTurnCheckpoint(): void {
  turnStartSha = readGitHeadSha();
  turnStartShas = readAllRepoShas();
}

export function resetTurnCheckpoint(): void {
  turnStartSha = "";
  turnStartShas = [];
}

export function appendTurnCheckpoint(args: JsonObject): void {
  if (ENTITY_ID_FIELD !== "chatId") return;
  if (RUN_ID || turnStartSha === "") return;
  if (!isEvaOwnedBranch(readCurrentBranch()) || isReadOnlyCheckout()) return;
  const afterSha = readGitHeadSha();
  if (afterSha === "") return;
  args.beforeSha = turnStartSha;
  args.afterSha = afterSha;
  args.beforeShas = turnStartShas;
  args.afterShas = readAllRepoShas();
}
