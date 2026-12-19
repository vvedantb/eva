import type { Infer } from "convex/values";
import type { Doc, Id } from "../_generated/dataModel";
import type { MutationCtx } from "../_generated/server";
import {
  normalizeAIModel,
  type aiModelValidator,
  type reasoningLevelValidator,
} from "../validators";
import {
  assertProviderAccountUsableBy,
  resolveDefaultProviderAccountId,
} from "../_userProviderAccounts/defaults";
import {
  chatSeedFields,
  ensureWorkSession,
  type OwnerEntity,
} from "../_sessions/ownedSession";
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

export async function seedNewTaskChat(
  ctx: MutationCtx & { userId: Id<"users"> },
  taskId: Id<"agentTasks">,
  repo: Doc<"githubRepos">,
  picks: NewTaskPicks,
): Promise<void> {
  if (picks.projectId !== undefined && picks.model === undefined) return;
  const model = normalizeAIModel(picks.model ?? repo.defaultModel);
  const [task, providerAccountId] = await Promise.all([
    ctx.db.get(taskId),
    picks.providerAccountId === undefined
      ? resolveDefaultProviderAccountId(ctx.db, ctx.userId, model)
      : assertProviderAccountUsableBy(
          ctx.db,
          picks.providerAccountId,
          ctx.userId,
        ),
  ]);
  if (!task) return;
  await ensureWorkSession(
    ctx,
    { kind: "task", task },
    chatSeedFields({
      model,
      providerAccountId,
      traits: {
        effortLevel: picks.reasoningLevel ?? repo.defaultReasoningLevel,
        thinkingEnabled: picks.thinkingEnabled ?? repo.defaultThinkingEnabled,
        use1mContext: picks.use1mContext ?? repo.defaultUse1mContext,
        fastMode: picks.fastMode ?? repo.defaultFastMode,
      },
    }),
  );
}

export async function setWorkChatModel(
  ctx: MutationCtx,
  target: OwnerEntity,
  model: string,
): Promise<void> {
  const { session, mainChat } = await ensureWorkSession(ctx, target);
  const lastModel = normalizeAIModel(model);
  if (mainChat.lastModel === lastModel) return;
  await setSessionChatModel(ctx, { chat: mainChat, session }, lastModel);
}
