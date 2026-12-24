import { v, type Infer } from "convex/values";
import { errorMessage } from "@vvedantb/server";
import { internal } from "./_generated/api";
import { workflow } from "./workflowManager";
import { runOneShotAgent } from "./_agentJobs/runOneShotAgent";
import {
  buildPrReviewMessage,
  buildPrReviewPrompt,
  parsePrReview,
} from "./_prReview/prompt";
import type { prReviewFields } from "./_validators/tableFields";

const MIN_CHANGED_LINES = 3;

/**
 * Eva's one automatic review of a PR (`startPrReview`). A second model reads
 * the chat's requests, the diff and a read-only checkout, and never the
 * author's account of the change. Findings go to the author's chat as one
 * message; a clean or failed review is only recorded. It never blocks the PR.
 */
export const prReviewWorkflow = workflow.define({
  args: { reviewId: v.id("prReviews") },
  handler: async (step, { reviewId }): Promise<void> => {
    let model: Infer<typeof prReviewFields.model>;
    const finish = async (state: Infer<typeof prReviewFields.state>) => {
      await step.runMutation(internal._prReview.functions.finish, {
        reviewId,
        state,
        model,
      });
    };
    const fail = (error: string) => finish({ kind: "failed", error, at: Date.now() });

    try {
      const context = await step.runQuery(internal._prReview.functions.getContext, {
        reviewId,
      });
      if (context === null) {
        await fail("The pull request, its branch or its chat is gone.");
        return;
      }
      const { repo } = context;

      let reviewer: (typeof context.reviewers)[number] | undefined;
      for (const candidate of context.reviewers) {
        const usable =
          candidate.providerAccountId !== undefined ||
          (
            await step.runAction(internal._github.prRecapService.checkProviderAuth, {
              repoId: repo.id,
              model: candidate.model,
            })
          ).ok;
        if (usable) {
          reviewer = candidate;
          break;
        }
      }
      if (reviewer === undefined) {
        await fail("No Claude or Cursor account is connected.");
        return;
      }
      model = reviewer.model;

      const diff = await step.runAction(internal._prReview.readDiff.readDiff, {
        installationId: repo.installationId,
        owner: repo.owner,
        repo: repo.name,
        prNumber: context.prNumber,
      });
      if (diff.changedLines < MIN_CHANGED_LINES) {
        await finish({ kind: "skipped", reason: "The diff is too small.", at: Date.now() });
        return;
      }

      await runOneShotAgent(step, {
        ownerId: reviewId,
        userId: context.userId,
        installationId: repo.installationId,
        repo: { id: repo.id, owner: repo.owner, name: repo.name },
        sandbox: {
          baseBranch: context.headBranch,
          createRetry: { maxAttempts: 2, initialBackoffMs: 2000, base: 2 },
          skipStartupCommands: true,
        },
        agent: { ...reviewer, allowedTools: "Read,Glob,Grep", readOnly: true },
        prompt: buildPrReviewPrompt({ requests: context.requests, ...diff }),
        onResult: async (result) => {
          if (!result.success || !result.result) {
            await fail(result.error ?? "The reviewer gave no answer.");
            return;
          }
          const findings = parsePrReview(result.result);
          if (findings === null) {
            await fail("The reviewer's answer had no valid findings block.");
            return;
          }
          if (findings.length === 0) {
            await finish({ kind: "clean", at: Date.now() });
            return;
          }
          const target = await step.runQuery(internal._prReview.functions.getDelivery, {
            reviewId,
          });
          if (target === null) {
            await fail("The chat or the pull request closed before the findings arrived.");
            return;
          }
          await step.runAction(internal.mcp.nodeActions.orchestratorSendMessage, {
            clerkUserId: target.clerkUserId,
            kind: target.kind,
            id: target.id,
            message: buildPrReviewMessage({ ...target, findings }),
            sentViaOrchestrator: true,
            systemSender: { kind: "prCheck" },
          });
          await finish({ kind: "reported", findings, at: Date.now() });
        },
        onError: fail,
      });
    } catch (error) {
      await fail(errorMessage(error));
    }
  },
});
