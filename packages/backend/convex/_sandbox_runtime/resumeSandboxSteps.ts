import type { WorkflowCtx } from "@convex-dev/workflow";
import type { Id } from "../_generated/dataModel";
import { internal } from "../_generated/api";
import { preferPersistedSandboxId } from "../_sandbox/resolveExistingSandboxId";

type EnsureSandboxStartedArgs = {
  sandboxId?: string;
  repoId: Id<"githubRepos">;
  streamingEntityId?: string;
  sandboxRunning?: boolean;
};

async function setResumeActivity(
  step: WorkflowCtx,
  entityId: string,
  label: string,
): Promise<void> {
  await step.runMutation(internal.streaming.internalSet, {
    entityId,
    currentActivity: JSON.stringify([
      { type: "tool", label, status: "active" },
    ]),
  });
}

export async function ensureSandboxStartedSteps(
  step: WorkflowCtx,
  args: EnsureSandboxStartedArgs,
): Promise<{ thawId: string | undefined }> {
  const thawStartedAt = Date.now();
  console.log(
    `[sandbox] ensureSandboxStartedSteps begin repoId=${args.repoId} sandboxId=${args.sandboxId ?? "none"} streamingEntityId=${args.streamingEntityId ?? "none"}`,
  );
  const thawId = preferPersistedSandboxId({
    sandboxId: args.sandboxId,
  });
  if (!thawId) {
    console.log(
      `[sandbox] ensureSandboxStartedSteps no thaw id (elapsed=${Date.now() - thawStartedAt}ms)`,
    );
    return { thawId };
  }

  if (args.streamingEntityId && !args.sandboxRunning) {
    await setResumeActivity(
      step,
      args.streamingEntityId,
      "Resuming sandbox...",
    );
  }
  console.log(
    `[sandbox] ensureSandboxStartedSteps skip-kickoff thawId=${thawId} elapsed=${Date.now() - thawStartedAt}ms`,
  );
  return { thawId };
}
