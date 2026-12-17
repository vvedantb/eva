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
import { chatSeedFields, ensureWorkSession } from "../_sessions/ownedSession";
import { setSessionChatModel } from "../_sessionChats/mutations";

/** What a new task's form or caller picked; each absent field is the repo's default. */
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
 * A new task's model, traits and account go on its chat, the one place they
 * live. A quick task's chat is made now, on the picks or the repo's defaults
 * and the creator's default account. A project task's chat is made on first
 * need from Eva's (`chatSeedSettings`), unless the caller picked a model.
 */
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

/**
 * Puts a task's chat on the model the project coordinator picked. Every later
 * run and message reads the chat's model, so the pick holds until a message
 * names another one. Like the composer picker (`setSessionChatModel`), the
 * sticky account moves to the new model's provider now, so a task switched
 * to Grok does not sit on a Claude account. The next turn inserts the
 * cross-provider handoff (`_shared/modelHandoff.ts`).
 */
export async function setTaskChatModel(
  ctx: MutationCtx,
  task: Doc<"agentTasks">,
  model: string,
): Promise<void> {
  const { session, mainChat } = await ensureWorkSession(ctx, {
    kind: "task",
    task,
  });
  const lastModel = normalizeAIModel(model);
  if (mainChat.lastModel === lastModel) return;
  await setSessionChatModel(ctx, { chat: mainChat, session }, lastModel);
}
