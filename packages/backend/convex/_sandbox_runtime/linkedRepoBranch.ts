"use node";

import { quote } from "shell-quote";
import type { SandboxHandle } from "../_sandbox/provider";
import { execHandle } from "./helpers";

/**
 * Puts a linked clone on its session branch. A local branch is kept as it is.
 * Without one, the branch starts from its pushed copy when GitHub has it, and
 * from the base only when it does not: a clone whose first setup died before
 * the checkout looks like a finished one, and its earlier work is on GitHub.
 */
export async function checkoutLinkedRepoBranch(
  sandbox: SandboxHandle,
  repo: { path: string; branchName: string; baseBranch: string },
): Promise<void> {
  const inRepo = (command: string, timeoutSeconds: number) =>
    execHandle(
      sandbox,
      `cd ${quote([repo.path])} && ${command}`,
      timeoutSeconds,
      "/",
    );
  const branch = quote([repo.branchName]);
  const base = quote([repo.baseBranch]);
  const local = await inRepo(
    `git show-ref --verify --quiet refs/heads/${branch} && echo yes || echo no`,
    10,
  );
  if (local.trim() === "yes") {
    await inRepo(`git checkout ${branch}`, 30);
    return;
  }
  const pushed = await inRepo(
    `git ls-remote --heads origin refs/heads/${branch}`,
    30,
  );
  const start = pushed.trim() === "" ? base : branch;
  await inRepo(
    `git fetch origin +refs/heads/${start}:refs/remotes/origin/${start}`,
    120,
  );
  await inRepo(`git checkout -B ${branch} origin/${start}`, 30);
}
