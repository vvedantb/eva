import { v, type Infer } from "convex/values";
import {
  authMutation,
  authQuery,
  hasRepoAccess,
  isOnSomeoneElsesComputer,
} from "./functions";
import { stopChat } from "./_sessions/stop";
import { ensureOwnerChat } from "./_sessions/ownedSession";
import { mobileChatValidator, resolveMobileChat, type ResolvedMobileChat } from "./_mobile/chatTarget";
import {
  sendSessionChatMessage,
  stickyTurnSettings,
} from "./_sessions/execution";
import {
  createSession,
  type AuthMutationCtx,
} from "./_sessions/mutations";
import {
  setSessionChatModel,
  setSessionChatTraits,
} from "./_sessionChats/mutations";
import type { Doc, Id } from "./_generated/dataModel";
import type { DatabaseReader } from "./_generated/server";
import { isValidTimeZone } from "@eva/shared/timeZone";
import {
  aiModelValidator,
  normalizeAIModel,
  previewAnnotationValidator,
  reasoningLevelValidator,
} from "./validators";
import { computerChoiceValidator } from "./_validators/tableFields";

/** One chat by target, for the chat screen. Null when missing or not allowed. */
export const get = authQuery({
  args: { target: v.string() },
  returns: v.union(mobileChatValidator, v.null()),
  handler: async (ctx, args) => {
    const resolved = await resolveMobileChat(ctx.db, args.target);
    if (!resolved) return null;
    if (!(await canOpenChat(ctx.db, resolved, ctx.userId))) return null;
    return resolved.chat;
  },
});

async function canOpenChat(
  db: DatabaseReader,
  { entity, repoId }: ResolvedMobileChat,
  userId: Id<"users">,
): Promise<boolean> {
  if (entity.kind === "session" && isOnSomeoneElsesComputer(entity.context.session, userId)) {
    return false;
  }
  return hasRepoAccess(db, repoId, userId);
}

async function resolveWritableChat(ctx: AuthMutationCtx, target: string) {
  const resolved = await resolveMobileChat(ctx.db, target);
  if (!resolved) throw new Error("Chat not found");
  if (!(await canOpenChat(ctx.db, resolved, ctx.userId))) throw new Error("Not authorized");
  return resolved;
}

const traitArgs = {
  reasoningLevel: v.optional(reasoningLevelValidator),
  thinkingEnabled: v.optional(v.boolean()),
  use1mContext: v.optional(v.boolean()),
  fastMode: v.optional(v.boolean()),
};

const sendArgs = {
  target: v.string(),
  message: v.string(),
  displayContent: v.optional(v.string()),
  annotation: v.optional(previewAnnotationValidator),
  attachmentStorageIds: v.optional(v.array(v.id("_storage"))),
  settings: v.optional(
    v.object({
      model: aiModelValidator,
      ...traitArgs,
      providerAccountId: v.optional(v.id("userProviderAccounts")),
    }),
  ),
  timeZone: v.string(),
};

const sendArgsValidator = v.object(sendArgs);

async function rememberTimeZone(
  ctx: AuthMutationCtx,
  project: Doc<"projects"> | undefined,
  timeZone: string | undefined,
): Promise<void> {
  if (timeZone === undefined || !isValidTimeZone(timeZone)) return;
  if (project && project.timeZone !== timeZone) {
    await ctx.db.patch(project._id, { timeZone });
  }
  const user = await ctx.db.get(ctx.userId);
  if (user && user.timeZone !== timeZone) {
    await ctx.db.patch(user._id, { timeZone });
  }
}

/**
 * The whole decision of `send` for one caller. The web and phone mutation and
 * the preview-link HTTP route (`previewComments.sendForUser`) both run it, so
 * a message from a direct sandbox link takes the same path as one from the app.
 * A message that `@`-mentions only teammates stays quiet, except as the first
 * message of a project's chat, which creates the chat and runs.
 * A preview comment's screenshot rides along as an attachment, so Eva sees it.
 */
export async function sendChatMessage(
  ctx: AuthMutationCtx,
  args: Omit<Infer<typeof sendArgsValidator>, "timeZone"> & {
    timeZone: string | undefined;
  },
): Promise<null> {
  const message = args.message.trim();
  if (!message) return null;
  const { chat, entity } = await resolveWritableChat(ctx, args.target);
  if (!chat.canReply) throw new Error("This chat is closed");
  await rememberTimeZone(ctx, entity.kind === "project" ? entity.project : undefined, args.timeZone);
  const context =
    entity.kind === "session"
      ? entity.context
      : await ensureOwnerChat(ctx, { kind: "project", project: entity.project });
  const snapshot = args.annotation?.snapshot;
  const attachmentStorageIds = snapshot
    ? [...(args.attachmentStorageIds ?? []), snapshot]
    : args.attachmentStorageIds;
  await sendSessionChatMessage(ctx, {
    context,
    userId: ctx.userId,
    content: message,
    displayContent: args.displayContent?.trim() || undefined,
    annotation: args.annotation,
    settings: args.settings
      ? { ...args.settings, attachmentStorageIds }
      : stickyTurnSettings(
          context.chat,
          normalizeAIModel(context.chat.lastModel ?? chat.model),
          attachmentStorageIds,
        ),
    personTyped: chat.parentId !== undefined,
  });
  return null;
}

/**
 * Sends a person's message in any chat the apps open (session chat, quick
 * task, project). The server alone decides whether it runs now or queues:
 * behind a running turn, for a free parallel-chat slot, for a usage-limit
 * reset, or for Eva to wake (`sendSessionChatMessage`). A project task that
 * waits on its question takes the message as the answer.
 * `attachmentStorageIds` come from `messages.generateUploadUrl` uploads.
 */
export const send = authMutation({
  args: sendArgs,
  returns: v.null(),
  handler: (ctx, args) => sendChatMessage(ctx, args),
});

/**
 * The composer model picker on the web and the phone: sets a chat's sticky
 * model and traits, which `send` then uses. A model pick reconciles the
 * sticky account to the model's provider (`setSessionChatModel`). A
 * project's pick lands on its coordinator chat, created on first need.
 */
export const setModel = authMutation({
  args: {
    target: v.string(),
    model: v.optional(aiModelValidator),
    ...traitArgs,
  },
  returns: v.null(),
  handler: async (ctx, args) => {
    const { target, model, ...traits } = args;
    const { chat, entity } = await resolveWritableChat(ctx, target);
    if (!chat.canReply) throw new Error("This chat is closed");
    switch (entity.kind) {
      case "session":
        if (model !== undefined)
          await setSessionChatModel(ctx, entity.context, model);
        await setSessionChatTraits(ctx, entity.context.chat._id, traits);
        return null;
      case "project": {
        const context = await ensureOwnerChat(ctx, { kind: "project", project: entity.project });
        if (model !== undefined) await setSessionChatModel(ctx, context, model);
        await setSessionChatTraits(ctx, context.chat._id, traits);
        return null;
      }
    }
  },
});

/**
 * The chat Stop button, on the web, the phone and MCP: stops the exact chat
 * the target names (its open turn) and the work session's run shown in it.
 * What was queued before it waits for Steer.
 */
export const stop = authMutation({
  args: { target: v.string() },
  returns: v.null(),
  handler: async (ctx, args) => {
    const { entity } = await resolveWritableChat(ctx, args.target);
    switch (entity.kind) {
      case "session":
        await stopChat(ctx, entity.context);
        return null;
      case "project":
        return null;
    }
  },
});

/**
 * Starts a session with `prompt` as its first message: the sessions landing
 * composer on the web and the phone, and every "start a session for this"
 * button. The composer footer's model, traits, account and base branch are
 * optional; each absent one is the default. MCP `launch_session` starts its
 * sessions here too. Open the returned `sessionId` (or `numId`) as the chat.
 */
export const start = authMutation({
  args: {
    repoId: v.id("githubRepos"),
    prompt: v.string(),
    title: v.optional(v.string()),
    attachmentStorageIds: v.optional(v.array(v.id("_storage"))),
    model: v.optional(aiModelValidator),
    ...traitArgs,
    providerAccountId: v.optional(
      v.union(v.id("userProviderAccounts"), v.null()),
    ),
    baseBranch: v.optional(v.string()),
    stackOnPrNumber: v.optional(v.number()),
    linkedRepoIds: v.optional(v.array(v.id("githubRepos"))),
    repoGroupId: v.optional(v.id("repoGroups")),
    installDependencies: v.optional(v.boolean()),
    fromSessionId: v.optional(v.id("sessions")),
    sentViaOrchestrator: v.optional(v.boolean()),
    computerId: v.optional(computerChoiceValidator),
    ownFolder: v.optional(v.string()),
  },
  returns: v.object({ sessionId: v.id("sessions"), numId: v.number() }),
  handler: async (ctx, { prompt: rawPrompt, ...args }) => {
    const prompt = rawPrompt.trim();
    if (!prompt) throw new Error("Write a prompt first");
    if (!(await hasRepoAccess(ctx.db, args.repoId, ctx.userId)))
      throw new Error("Not authorized");
    const repo = await ctx.db.get(args.repoId);
    if (!repo) throw new Error("Repository not found");
    return await createSession(ctx, {
      ...args,
      message: prompt,
      model: args.model ?? normalizeAIModel(repo.defaultModel),
    });
  },
});

