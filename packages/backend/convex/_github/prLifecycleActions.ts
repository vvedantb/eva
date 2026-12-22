import { internal } from "../_generated/api";
import type { MutationCtx } from "../_generated/server";

export type PrLifecycleBaseArgs = {
  installationId: number;
  repoOwner: string;
  repoName: string;
  prNumber: number;
};

export type PrLifecycleTransition =
  | { kind: "close" }
  | { kind: "reopen"; asReady: boolean };

export async function schedulePrLifecycleActions(
  ctx: Pick<MutationCtx, "scheduler">,
  baseArgs: PrLifecycleBaseArgs,
  transition: PrLifecycleTransition,
): Promise<void> {
  if (transition.kind === "close") {
    await ctx.scheduler.runAfter(
      0,
      internal.taskWorkflowActions.closePullRequest,
      baseArgs,
    );
    return;
  }
  await ctx.scheduler.runAfter(
    0,
    internal.taskWorkflowActions.reopenPullRequest,
    { ...baseArgs, asReady: transition.asReady },
  );
}
