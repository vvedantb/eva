import type { Doc } from "../_generated/dataModel";
import type { MutationCtx } from "../_generated/server";
import {
  DEFAULT_AI_MODEL,
  launchTraitsFromStored,
  normalizeAIModel,
} from "../validators";
import { reconcileProviderAccountForModel } from "../_userProviderAccounts/defaults";

/** The model, account and traits an automation's agents run with. */
export async function automationAgent(
  ctx: MutationCtx,
  automation: Doc<"automations">,
  repo: Doc<"githubRepos">,
) {
  const model = normalizeAIModel(
    automation.model ?? repo.defaultModel ?? DEFAULT_AI_MODEL,
  );
  const providerAccountId =
    automation.providerAccountId === undefined
      ? undefined
      : await reconcileProviderAccountForModel(
          ctx.db,
          automation.createdBy,
          model,
          automation.providerAccountId,
        );
  return {
    model,
    providerAccountId,
    ...launchTraitsFromStored(model, {
      reasoningLevel: automation.reasoningLevel ?? repo.defaultReasoningLevel,
      thinkingEnabled:
        automation.thinkingEnabled ?? repo.defaultThinkingEnabled,
      use1mContext: automation.use1mContext ?? repo.defaultUse1mContext,
      fastMode: automation.fastMode ?? repo.defaultFastMode,
    }),
  };
}
