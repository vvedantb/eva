import type { Infer } from "convex/values";
import type { Doc, Id } from "../_generated/dataModel";
import type { MutationCtx } from "../_generated/server";
import {
  getAIModelProvider,
  normalizeAIModel,
  type aiModelValidator,
  type reasoningLevelValidator,
} from "../validators";
import {
  assertProviderAccountUsableBy,
  resolveDefaultProviderAccountId,
} from "../_userProviderAccounts/defaults";
import { ensureOwnerChat, type OwnerEntity } from "../_sessions/ownedSession";
import type { ChatSettingsSource } from "../_sessionChats/helpers";
import { setSessionChatModel } from "../_sessionChats/mutations";

export type NewTaskPicks = {
  projectId?: Id<"projects">;
  model?: Infer<typeof aiModelValidator>;
  providerAccountId?: Id<"userProviderAccounts"> | null;
  reasoningLevel?: Infer<typeof reasoningLevelValidator>;
  thinkingEnabled?: boolean;
  use1mContext?: boolean;
  fastMode?: boolean;
};

/**
 * The chat settings a new piece of work starts with from the New dialog's
 * picks. Undefined for a project session with no model picked: it starts on
 * `PROJECT_TASK_DEFAULT_MODEL` (`workChatSeed`).
 */
export async function newWorkChatSeed(
  ctx: MutationCtx & { userId: Id<"users"> },
  repo: Doc<"githubRepos">,
  picks: NewTaskPicks,
): Promise<ChatSettingsSource | undefined> {
  if (picks.projectId !== undefined && picks.model === undefined) return undefined;
  const model = normalizeAIModel(picks.model ?? repo.defaultModel);
  const providerAccountId =
    picks.providerAccountId === undefined
      ? await resolveDefaultProviderAccountId(ctx.db, ctx.userId, model)
      : await assertProviderAccountUsableBy(ctx.db, picks.providerAccountId, ctx.userId);
  return {
    lastModel: model,
    provider: getAIModelProvider(model),
    providerAccountId,
    lastReasoningLevel: picks.reasoningLevel ?? repo.defaultReasoningLevel,
    lastThinkingEnabled: picks.thinkingEnabled ?? repo.defaultThinkingEnabled,
    lastUse1mContext: picks.use1mContext ?? repo.defaultUse1mContext,
    lastFastMode: picks.fastMode ?? repo.defaultFastMode,
  };
}

/** Sets the model of a work session's main chat, or of a project's coordinator chat. */
export async function setWorkChatModel(
  ctx: MutationCtx,
  target: OwnerEntity,
  model: string,
): Promise<void> {
  const { session, chat } = await ensureOwnerChat(ctx, target);
  const lastModel = normalizeAIModel(model);
  if (chat.lastModel === lastModel) return;
  await setSessionChatModel(ctx, { chat, session }, lastModel);
}
