import type { MutationCtx } from "../_generated/server";
import type { Doc, Id } from "../_generated/dataModel";
import { internal } from "../_generated/api";
import { createNotification } from "../notifications";
import { formatMessagePreview } from "../_messages/preview";
import { authorDisplayName, teamMentionRecipients } from "./mentionRecipients";
import { stripMentionTokens } from "./resolveDocMentions";
import { stripSkillTokens } from "./skillToken";
import {
  coordinatorProjectId,
  asWorkSession,
  type WorkSession,
} from "../_sessions/record";
import { syncReviewsOf } from "../_sessions/review";
import { NEEDS_YOU_TYPES, waitsForReply } from "@eva/shared/notificationRouting";
import { parseCitationSegments } from "@eva/shared/assistantCitation";
import { extractMentionedUserIds } from "./extractMentionedUserIds";
import {
  followingParticipantIds,
  joinThread,
  markThreadRead,
} from "../_messages/threadParticipants";

export type ChatMentionSurface =
  | {
      kind: "session";
      session: Doc<"sessions">;
      chat?: Doc<"sessionChats">;
    }
  | { kind: "project"; project: Doc<"projects"> }
  | { kind: "task"; session: WorkSession };

const SURFACE_NAME: Record<ChatMentionSurface["kind"], string> = {
  session: "session",
  project: "project",
  task: "task",
};

function notificationTarget(surface: ChatMentionSurface): {
  repoId?: Id<"githubRepos">;
  sessionId?: Id<"sessions">;
  projectId?: Id<"projects">;
} {
  switch (surface.kind) {
    case "session":
      return { repoId: surface.session.repoId, sessionId: surface.session._id };
    case "project":
      return { repoId: surface.project.repoId, projectId: surface.project._id };
    case "task":
      return {
        repoId: surface.session.repoId,
        projectId: surface.session.projectId,
        sessionId: surface.session._id,
      };
  }
}

function surfaceTitle(surface: ChatMentionSurface): string {
  switch (surface.kind) {
    case "session":
      return surface.session.title;
    case "project":
      return surface.project.title;
    case "task":
      return surface.session.title;
  }
}

async function ownerSurface(
  ctx: MutationCtx,
  surface: ChatMentionSurface,
): Promise<ChatMentionSurface> {
  if (surface.kind !== "session") return surface;
  const projectId = coordinatorProjectId(surface.session);
  if (projectId !== undefined) {
    const project = await ctx.db.get(projectId);
    return project ? { kind: "project", project } : surface;
  }
  const work = asWorkSession(surface.session);
  return work?.projectId !== undefined ? { kind: "task", session: work } : surface;
}

const OWN_NOTIFICATIONS_SCAN = 200;

async function answeredPeople(
  ctx: MutationCtx,
  content: string,
): Promise<ReadonlySet<Id<"users">>> {
  const quotedIds = parseCitationSegments(content).flatMap((segment) => {
    const id =
      segment.kind === "citation"
        ? ctx.db.normalizeId("messages", segment.messageId)
        : null;
    return id ? [id] : [];
  });
  const quoted = await Promise.all(quotedIds.map((id) => ctx.db.get(id)));
  return new Set([
    ...extractMentionedUserIds(ctx, content),
    ...quoted.flatMap((message) => (message?.userId ? [message.userId] : [])),
  ]);
}

const SETTLED_BY_POSTING = [...NEEDS_YOU_TYPES, "routed_question", "thread_answer", "system"] as const;

async function settleOwnNotifications(
  ctx: MutationCtx,
  args: {
    content: string;
    authorUserId: Id<"users">;
    surface: ChatMentionSurface;
    threadRoot?: Doc<"messages">;
  },
): Promise<void> {
  const target = notificationTarget(await ownerSurface(ctx, args.surface));
  const chatTarget = target.sessionId ?? target.projectId;
  const perType = await Promise.all(
    SETTLED_BY_POSTING.map((type) =>
      ctx.db
        .query("notifications")
        .withIndex("by_chat_target_type_read", (q) =>
          q.eq("chatTarget", chatTarget).eq("type", type).eq("read", false),
        )
        .take(OWN_NOTIFICATIONS_SCAN),
    ),
  );
  const own = perType.flat().filter((row) => row.userId === args.authorUserId);
  if (own.length === 0) return;
  const answered = await answeredPeople(ctx, args.content);
  const settled = own.filter((row) =>
    waitsForReply(row)
      ? row.askedBy !== undefined && answered.has(row.askedBy)
      : args.threadRoot === undefined && row.threadRootId === undefined,
  );
  await Promise.all(settled.map((row) => ctx.db.patch(row._id, { read: true })));
  await syncReviewsOf(ctx, settled);
}

const ROUTING_MESSAGE_LIMIT = 4000;

export async function notifyChatMentions(
  ctx: MutationCtx,
  args: {
    content: string;
    authorUserId: Id<"users">;
    surface: ChatMentionSurface;
    threadRoot?: Doc<"messages">;
  },
): Promise<Id<"users">[]> {
  await settleOwnNotifications(ctx, args);
  if (args.threadRoot !== undefined) {
    await markThreadRead(ctx, args.authorUserId, args.threadRoot, true);
  }
  const recipients = await teamMentionRecipients(
    ctx,
    args.content,
    notificationTarget(args.surface).repoId,
    new Set([args.authorUserId]),
  );
  if (recipients.length === 0) return [];

  const [surface, authorName] = await Promise.all([
    ownerSurface(ctx, args.surface),
    authorDisplayName(ctx, args.authorUserId),
  ]);
  const target = notificationTarget(surface);
  const title =
    args.threadRoot === undefined
      ? `${authorName} mentioned you in a ${SURFACE_NAME[surface.kind]} chat`
      : `${authorName} mentioned you in a thread`;
  const message = formatMessagePreview(args.content);

  const routed: {
    notificationId: Id<"notifications">;
    userId: Id<"users">;
    mentionedName: string;
  }[] = [];

  for (const userId of recipients) {
    const notificationId = await createNotification(ctx, {
      userId,
      type: "mention",
      title,
      message,
      ...target,
      threadRootId: args.threadRoot?._id,
      routesUrgency: true,
      askedBy: args.authorUserId,
    });
    const mentioned = await ctx.db.get(userId);
    routed.push({
      notificationId,
      userId,
      mentionedName: mentioned?.fullName?.trim() || "them",
    });
  }

  if (routed.length === 0) return recipients;

  await ctx.scheduler.runAfter(0, internal.mentionRouting.routeMentions, {
    items: routed,
    message: stripSkillTokens(stripMentionTokens(args.content)).slice(
      0,
      ROUTING_MESSAGE_LIMIT,
    ),
    authorName,
    surface: surface.kind,
    entityTitle: surfaceTitle(surface),
  });
  return recipients;
}

export async function notifyThreadReply(
  ctx: MutationCtx,
  args: {
    content: string;
    authorUserId: Id<"users">;
    rootId: Id<"messages">;
    mentionedIds: readonly Id<"users">[];
    surface: ChatMentionSurface;
  },
): Promise<void> {
  const skip = new Set<Id<"users">>([args.authorUserId, ...args.mentionedIds]);
  const recipients = (await followingParticipantIds(ctx.db, args.rootId)).filter(
    (userId) => !skip.has(userId),
  );
  if (recipients.length === 0) return;
  const [surface, authorName] = await Promise.all([
    ownerSurface(ctx, args.surface),
    authorDisplayName(ctx, args.authorUserId),
  ]);
  const title = `${authorName} replied in a thread`;
  const message = formatMessagePreview(args.content);
  for (const userId of recipients) {
    await createNotification(ctx, {
      userId,
      type: "thread_reply",
      title,
      message,
      ...notificationTarget(surface),
      threadRootId: args.rootId,
    });
  }
}

export async function notifyThreadAnswer(
  ctx: MutationCtx,
  args: {
    askerId: Id<"users">;
    rootId: Id<"messages">;
    content: string;
    surface: ChatMentionSurface;
  },
): Promise<void> {
  await joinThread(ctx, args.rootId, args.askerId);
  const surface = await ownerSurface(ctx, args.surface);
  await createNotification(ctx, {
    userId: args.askerId,
    type: "thread_answer",
    title: "Eva answered your question in a thread",
    message: formatMessagePreview(args.content),
    ...notificationTarget(surface),
    threadRootId: args.rootId,
  });
}
