import { v } from "convex/values";
import { FALLBACK_GIT_BASE_BRANCH } from "@eva/shared";
import { errorMessage } from "@vvedantb/server";
import { internal } from "./_generated/api";
import { workflow } from "./workflowManager";
import { aiModelValidator, reasoningLevelValidator } from "./validators";
import { runOneShotAgent } from "./_agentJobs/runOneShotAgent";
import { buildRunVideoPrompt } from "./_automationVideo/prompt";
import { automationRunStreamingEntityId } from "./_chat/agentStreamIds";

/**
 * Makes the video of a finished run in its own sandbox: an agent records the
 * running app and renders the clips with music. The run's report is already
 * saved, so a video that fails never costs the text.
 */
export const automationVideoWorkflow = workflow.define({
  args: {
    runId: v.id("automationRuns"),
    repoId: v.id("githubRepos"),
    userId: v.id("users"),
    installationId: v.number(),
    title: v.string(),
    report: v.string(),
    publishedAt: v.number(),
    agent: v.object({
      model: aiModelValidator,
      providerAccountId: v.optional(v.id("userProviderAccounts")),
      reasoningLevel: v.optional(reasoningLevelValidator),
      thinkingEnabled: v.optional(v.boolean()),
      use1mContext: v.optional(v.boolean()),
      fastMode: v.optional(v.boolean()),
    }),
  },
  handler: async (step, args): Promise<void> => {
    const fail = async (error: string) => {
      await step.runMutation(internal.automations.finishRunVideo, {
        runId: args.runId,
        outcome: { error },
      });
    };
    const data = await step.runQuery(internal.automations.getAutomationData, {
      repoId: args.repoId,
    });
    if (!data) {
      await fail("Repo not found");
      return;
    }

    await runOneShotAgent(step, {
      ownerId: args.runId,
      userId: args.userId,
      installationId: args.installationId,
      repo: {
        id: data.sandboxRepoId,
        owner: data.repoOwner,
        name: data.repoName,
      },
      sandbox: {
        baseBranch: data.defaultBaseBranch ?? FALLBACK_GIT_BASE_BRANCH,
        automationRunId: args.runId,
      },
      streamingEntityId: automationRunStreamingEntityId(args.runId),
      agent: {
        ...args.agent,
        allowedTools: "Read,Write,Edit,Bash,Glob,Grep,Skill",
        runId: String(args.runId),
      },
      prompt: async (sandboxId) => {
        const target = { sandboxId, repoId: args.repoId };
        await step.runAction(
          internal.automationVideoActions.writeVideoKit,
          target,
        );
        const { port } = await step.runAction(
          internal.arenaActions.startAppForRun,
          target,
        );
        return buildRunVideoPrompt({
          title: args.title,
          report: args.report,
          publishedAt: args.publishedAt,
          port,
          rootDirectory: data.rootDirectory,
        });
      },
      onResult: async (result, sandboxId) => {
        if (!result.success) {
          await fail(result.error ?? "The video agent stopped early");
          return;
        }
        try {
          const storageId = await step.runAction(
            internal.automationVideoActions.uploadVideo,
            { sandboxId, repoId: args.repoId },
          );
          if (storageId === null) {
            await fail(result.result?.trim() || "The agent made no video");
            return;
          }
          await step.runMutation(internal.automations.finishRunVideo, {
            runId: args.runId,
            outcome: { storageId },
          });
        } catch (error) {
          await fail(errorMessage(error));
        }
      },
      onError: fail,
    });
  },
});
