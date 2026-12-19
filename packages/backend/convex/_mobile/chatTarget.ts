import { v } from "convex/values";
import type { GenericDatabaseReader } from "convex/server";
import type { DataModel, Doc, Id } from "../_generated/dataModel";
import {
  findMainChat,
  loadSessionChat,
  type SessionChatContext,
} from "../_sessionChats/helpers";
import { isSessionArchived } from "../_sessions/archive";
import { coordinatorProjectId, sessionIdOfTask, withWorkRecord } from "../_sessions/record";
import { chatSeedSettings } from "../_sessions/ownedSession";
import { findWorkChat } from "../_sessions/ownerState";
import { entityHref } from "@eva/shared";
import { taskHref } from "../_agentTasks/taskHref";
import { storedComposerTraits } from "../_shared/composerTraits";
import { aiModelValidator, reasoningLevelValidator } from "../validators";

export const mobileChatValidator = v.object({
  kind: v.union(v.literal("session"), v.literal("project")),
  title: v.string(),
  repoLabel: v.string(),
  repoId: v.id("githubRepos"),
  parentId: v.optional(v.id("sessionChats")),
  target: v.string(),
  canReply: v.boolean(),
  archived: v.optional(v.union(v.literal("task"), v.literal("project"))),
  model: v.optional(aiModelValidator),
  providerAccountId: v.optional(v.id("userProviderAccounts")),
  traits: v.object({
    effortLevel: v.optional(reasoningLevelValidator),
    thinkingEnabled: v.optional(v.boolean()),
    use1mContext: v.optional(v.boolean()),
    fastMode: v.optional(v.boolean()),
  }),
  sandboxActive: v.boolean(),
  sandboxBranch: v.optional(v.string()),
  intendedBranch: v.optional(v.string()),
  prUrl: v.optional(v.string()),
  webPath: v.string(),
  session: v.optional(
    v.object({
      id: v.id("sessions"),
      chatId: v.id("sessionChats"),
      title: v.string(),
      archived: v.boolean(),
      projectId: v.optional(v.id("projects")),
    }),
  ),
  project: v.optional(
    v.object({
      id: v.id("projects"),
      sessionChatId: v.optional(v.id("sessionChats")),
      sessionId: v.optional(v.id("sessions")),
    }),
  ),
});

export type MobileChat = typeof mobileChatValidator.type;

export type MobileChatEntity =
  | { kind: "session"; context: SessionChatContext }
  | { kind: "project"; project: Doc<"projects"> };

export function repoLabel(repo: Doc<"githubRepos">): string {
  return repo.label ?? repo.name;
}

export function sessionWebPath(repo: Doc<"githubRepos">, session: Doc<"sessions">): string {
  return entityHref("session", repo, session.numId);
}

type ResolvedMobileChat = {
  chat: MobileChat;
  entity: MobileChatEntity;
  repoId: Id<"githubRepos">;
};

function onExactChat(
  owner: ResolvedMobileChat,
  context: SessionChatContext,
): ResolvedMobileChat {
  const { chat } = context;
  if (owner.entity.kind === "session" && owner.entity.context.chat._id === chat._id) {
    return owner;
  }
  return {
    ...owner,
    entity: { kind: "session", context },
    chat: {
      ...owner.chat,
      parentId: chat._id,
      target: chat._id,
      canReply: owner.chat.canReply,
      model: chat.lastModel ?? owner.chat.model,
      providerAccountId: chat.providerAccountId,
      traits: storedComposerTraits(chat),
    },
  };
}

/**
 * The phone chat a target id names: a session chat, a session (its main
 * chat) or a project (its coordinator). An old task id (old shape until
 * tasksIntoSessions runs; also old `/quick-task/<id>` links) opens its session.
 */
export async function resolveMobileChat(
  db: GenericDatabaseReader<DataModel>,
  target: string,
): Promise<ResolvedMobileChat | null> {
  const oldTaskId = db.normalizeId("agentTasks", target);
  if (oldTaskId) {
    const movedTo = await sessionIdOfTask(db, oldTaskId);
    return movedTo ? await resolveMobileChat(db, movedTo) : null;
  }
  const sessionChatId = db.normalizeId("sessionChats", target);
  const sessionId = db.normalizeId("sessions", target);
  if (sessionChatId || sessionId) {
    const chatId = sessionChatId ?? (sessionId ? (await findMainChat(db, sessionId))?._id : undefined);
    const context = chatId ? await loadSessionChat(db, chatId) : null;
    if (!context) return null;
    const { chat } = context;
    const coordinatorOf = coordinatorProjectId(context.session);
    if (coordinatorOf !== undefined) {
      const owner = await resolveMobileChat(db, coordinatorOf);
      return owner && onExactChat(owner, context);
    }
    const work = await withWorkRecord(db, context.session);
    const session = work ?? context.session;
    const project = work?.projectId ? await db.get(work.projectId) : null;
    const repo = await db.get(session.repoId);
    if (!repo) return null;
    const archived =
      project === null
        ? undefined
        : session.deletedAt !== undefined
          ? "task"
          : project.archivedAt !== undefined
            ? "project"
            : undefined;
    const seed = work && project ? await chatSeedSettings(db, { kind: "work", session: work }) : null;
    const sandboxActive = session.status === "active";
    return {
      repoId: repo._id,
      entity: { kind: "session", context },
      chat: {
        kind: "session",
        title: session.title,
        repoLabel: repoLabel(repo),
        repoId: repo._id,
        parentId: chat._id,
        target: chat._id,
        canReply: session.deletedAt === undefined && archived === undefined,
        archived,
        model: chat.lastModel ?? seed?.model,
        providerAccountId: chat.providerAccountId,
        traits: storedComposerTraits(chat),
        sandboxActive,
        sandboxBranch: sandboxActive ? session.sandboxBranch : undefined,
        intendedBranch: session.branchName,
        prUrl: session.prUrl,
        webPath: await taskHref(db, repo, session, project),
        session: {
          id: session._id,
          chatId: chat._id,
          title: session.title,
          archived: isSessionArchived(session),
          projectId: session.projectId,
        },
      },
    };
  }

  const projectId = db.normalizeId("projects", target);
  if (projectId) {
    const project = await db.get(projectId);
    const repo = project ? await db.get(project.repoId) : null;
    if (!project || !repo) return null;
    const [owned, seed] = await Promise.all([
      findWorkChat(db, { kind: "project", project }),
      chatSeedSettings(db, { kind: "project", project }),
    ]);
    if (owned) {
      const { chat, session } = owned;
      const ownedSandboxActive = session.status === "active";
      return {
        repoId: repo._id,
        entity: { kind: "session", context: owned },
        chat: {
          kind: "project",
          title: project.title,
          repoLabel: repoLabel(repo),
          repoId: repo._id,
          parentId: chat._id,
          target: chat._id,
          canReply: project.archivedAt === undefined,
          archived: project.archivedAt === undefined ? undefined : "project",
          model: chat.lastModel ?? seed.model,
          providerAccountId: chat.providerAccountId,
          project: { id: project._id, sessionChatId: chat._id, sessionId: session._id },
          traits: storedComposerTraits(chat),
          sandboxActive: ownedSandboxActive,
          sandboxBranch: ownedSandboxActive ? session.sandboxBranch : undefined,
          intendedBranch: session.branchName,
          prUrl: project.prUrl,
          webPath: entityHref("project", repo, project.numId),
        },
      };
    }
    return {
      repoId: repo._id,
      entity: { kind: "project", project },
      chat: {
        kind: "project",
        title: project.title,
        repoLabel: repoLabel(repo),
        repoId: repo._id,
        target: project._id,
        canReply: project.archivedAt === undefined,
        archived: project.archivedAt === undefined ? undefined : "project",
        model: seed.model,
        providerAccountId: seed.providerAccountId,
        project: { id: project._id },
        traits: seed.traits,
        sandboxActive: false,
        sandboxBranch: undefined,
        intendedBranch: project.branchName,
        prUrl: project.prUrl,
        webPath: entityHref("project", repo, project.numId),
      },
    };
  }
  return null;
}
