import { v } from "convex/values";
import { modelTraitsExecutionFields } from "../_validators/aiModels";
import { sessionChatPersistenceIdValidator } from "../_sessionChats/helpers";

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
