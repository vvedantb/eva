import { v } from "convex/values";
import { modelTraitsExecutionFields } from "../_validators/aiModels";
import { sessionChatPersistenceIdValidator } from "../_sessionChats/helpers";

/**
 * Arguments of `prewarmSessionDaemon`. A leaf module: `_sessions/sandbox.ts`
 * and `_sandbox_runtime/execution.ts` read it at load time, and `daemonTurn.ts`
 * sits in an import cycle with them.
 */
export const chatDaemonPrewarmArgsFields = {
  sandboxId: v.string(),
  chatId: v.id("sessionChats"),
  repoId: v.id("githubRepos"),
  userId: v.id("users"),
  model: v.optional(v.string()),
  ...modelTraitsExecutionFields,
  allowedTools: v.optional(v.string()),
  providerAccountId: v.optional(v.id("userProviderAccounts")),
  credentialOwnerUserId: v.optional(v.id("users")),
  sessionPersistenceId: v.optional(sessionChatPersistenceIdValidator),
};
