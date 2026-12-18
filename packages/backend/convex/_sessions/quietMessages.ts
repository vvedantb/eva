import {
  chatMessageRoute,
  isSystemSentMessage,
  mentionsEva,
  projectChatStage,
  type ChatSurface,
} from "@eva/shared";
import { previewCommentRoute } from "@eva/shared/previewComments";
import { renderChatPost } from "@eva/shared/threadPrompt";
import { internal } from "../_generated/api";
import type { MutationCtx, QueryCtx } from "../_generated/server";
import { TRIAGE_DEBOUNCE_MS } from "../_replyTriage/judge";
import type { Doc, Id } from "../_generated/dataModel";
import type { SessionChatContext } from "../_sessionChats/helpers";
import { stripMentionTokens } from "../_mentions/resolveDocMentions";
import { stripSkillTokens } from "../_mentions/skillToken";
import { readChatPost } from "../_messages/chatPost";
import { recordChatPoster } from "../_sessionChats/posters";

/** The heading of the block that opens a turn with the people-only messages since the last turn. */
export const PEOPLE_SAID_HEADING = "People said since your last turn:";

/** The shared chat prompt rule for messages between people (every session, task and coordinator chat). */
export const PEOPLE_MESSAGES_INSTRUCTION = `

## Messages between people:
A message that @mentions only teammates, and a preview comment that does not mention you, is for the team, not for you, and starts no turn. Your next turn opens with those messages under "${PEOPLE_SAID_HEADING}". Read them as context; act on them only when a message to you asks for it. When a message @mentions you and others, answer only your part.`;

const PEOPLE_SAID_MAX_ROWS = 30;
const PEOPLE_SAID_MAX_CHARS = 12_000;
const PEOPLE_SAID_LINE_MAX_CHARS = 1_000;
const TURN_ANCHOR_SCAN = 50;
const USER_ROW_SCAN = 200;

/**
 * The wake rule surface of an existing chat for a message `authorId` posts
 * now (`chatMessageRoute`). A project's coordinator chat reads its stage
 * from stored facts (`projectChatStage`): a pinned question, Eva's first
 * turn, and its stored posters plus the author. Every other chat is a
 * session surface.
 */
export async function existingChatSurface(
  ctx: QueryCtx,
  { chat, session }: SessionChatContext,
  authorId: Id<"users">,
): Promise<ChatSurface> {
  if (session.owner.kind !== "project") return { kind: "session" };
  const firstTurn = await ctx.db
    .query("messages")
    .withIndex("by_parent_and_role", (q) =>
      q.eq("parentId", chat._id).eq("role", "assistant"),
    )
    .first();
  return {
    kind: "project",
    stage: projectChatStage({
      pinnedQuestion: chat.pinnedQuestion,
      evaFirstTurn: firstTurn ? "done" : "pending",
      posterIds: chat.posterIds,
      authorId,
    }),
  };
}

/**
 * Stores a person's chat message as a quiet row when its chat's rule says so
 * (`chatMessageRoute` on `existingChatSurface`), or when it is a preview
 * comment that does not mention Eva (`previewCommentRoute`): it starts no
 * turn and the next woken turn sees it (`peopleSaidBlock`). `mentionedIds`
 * is what `notifyChatMentions` notified, so a non-member or a self mention
 * counts as none. Returns whether the row was stored.
 */
export async function postQuietPersonMessage(
  ctx: MutationCtx,
  params: {
    context: SessionChatContext;
    userId: Id<"users">;
    mentionedIds: readonly Id<"users">[];
    row: Pick<Doc<"messages">, "content" | "attachmentStorageIds" | "annotation">;
  },
): Promise<boolean> {
  const surface = params.row.annotation
    ? null
    : await existingChatSurface(ctx, params.context, params.userId);
  const route =
    surface === null
      ? previewCommentRoute(params.row.content)
      : chatMessageRoute({
          surface,
          mentionsEva: mentionsEva(params.row.content),
          mentionedPeople: params.mentionedIds.length,
        });
  if (route !== "quiet") return false;
  const now = Date.now();
  const triage =
    surface !== null &&
    (await takesReplyTriage(ctx, {
      surface,
      session: params.context.session,
      mentionedPeople: params.mentionedIds.length,
    }));
  const messageId = await ctx.db.insert("messages", {
    parentId: params.context.chat._id,
    role: "user",
    ...params.row,
    timestamp: now,
    userId: params.userId,
    quiet: true,
    ...(triage ? { replyTriage: { state: "pending" as const, at: now } } : {}),
  });
  if (triage) {
    await ctx.scheduler.runAfter(
      TRIAGE_DEBOUNCE_MS,
      internal._replyTriage.run.triage,
      { messageId },
    );
  }
  await recordChatPoster(ctx, params.context.chat._id, {
    role: "user",
    userId: params.userId,
  });
  return true;
}

/**
 * Whether Jev reads a quiet message (`_replyTriage/`): the project has the
 * setting on, the chat is a group, and the message names no teammate. A
 * message for named teammates is for them; `@Eva` never gets here.
 */
async function takesReplyTriage(
  ctx: QueryCtx,
  params: {
    surface: ChatSurface;
    session: Doc<"sessions">;
    mentionedPeople: number;
  },
): Promise<boolean> {
  if (params.surface.kind !== "project" || params.surface.stage !== "group") {
    return false;
  }
  if (params.mentionedPeople > 0) return false;
  if (params.session.owner.kind !== "project") return false;
  const project = await ctx.db.get(params.session.owner.projectId);
  return project?.replyTriage === true;
}

async function turnAnchors(
  ctx: QueryCtx,
  chatId: Id<"sessionChats">,
): Promise<Doc<"messages">[]> {
  const anchors: Doc<"messages">[] = [];
  let scanned = 0;
  for await (const row of ctx.db
    .query("messages")
    .withIndex("by_parent_and_role", (q) =>
      q.eq("parentId", chatId).eq("role", "assistant"),
    )
    .order("desc")) {
    scanned += 1;
    if (row.isSystemAlert !== true) anchors.push(row);
    if (anchors.length === 2 || scanned >= TURN_ANCHOR_SCAN) break;
  }
  return anchors;
}

function peopleSaidText(content: string): string {
  const text = stripSkillTokens(stripMentionTokens(content))
    .replace(/\s+/g, " ")
    .trim();
  return text.length > PEOPLE_SAID_LINE_MAX_CHARS
    ? `${text.slice(0, PEOPLE_SAID_LINE_MAX_CHARS)}…`
    : text;
}

/**
 * The quiet rows (`postQuietPersonMessage`) between the chat's previous turn
 * and the turn being built, each with its author and time
 * (`renderChatPost`, as in a thread prompt), under `PEOPLE_SAID_HEADING`.
 * The newest assistant row is this turn's placeholder, which every caller of
 * `buildSessionPrompt` has already inserted; the one before it is the
 * previous turn. The previous turn starts at its `timestamp`, not its
 * creation time: a reply split by topic (`_projects/replyParts.ts`) adds rows
 * when the turn ends, and they keep the turn's start time. Keeps the newest
 * rows within about 30 rows and 12,000 characters.
 *
 * In a coordinator chat (`withMessageIds`) each post carries its message id,
 * and a last line gives the id of the person's message that started this
 * turn, so a reply can quote the message it answers (`<reply to="ID">`).
 * Empty when there is nothing to say.
 */
export async function peopleSaidBlock(
  ctx: QueryCtx,
  chatId: Id<"sessionChats">,
  { withMessageIds }: { withMessageIds: boolean },
): Promise<string> {
  const [current, previous] = await turnAnchors(ctx, chatId);
  if (current === undefined) return "";
  const quietRows: Doc<"messages">[] = [];
  let turnMessage: Doc<"messages"> | null | undefined;
  let scanned = 0;
  for await (const row of ctx.db
    .query("messages")
    .withIndex("by_parent_and_role", (q) => {
      const userRows = q.eq("parentId", chatId).eq("role", "user");
      return previous === undefined
        ? userRows.lt("_creationTime", current._creationTime)
        : userRows
            .gt("_creationTime", previous.timestamp)
            .lt("_creationTime", current._creationTime);
    })
    .order("desc")) {
    scanned += 1;
    if (row.quiet === true) quietRows.push(row);
    else if (
      turnMessage === undefined &&
      row.isSystemAlert !== true &&
      row.replyTo === undefined
    ) {
      turnMessage = isSystemSentMessage(row) ? null : row;
    }
    if (quietRows.length === PEOPLE_SAID_MAX_ROWS || scanned >= USER_ROW_SCAN)
      break;
  }
  const names = new Map<Id<"users">, string>();
  const posts: string[] = [];
  let used = 0;
  for (const row of quietRows) {
    const text = peopleSaidText(row.content);
    if (!text) continue;
    const post = renderChatPost(
      await readChatPost(ctx.db, { ...row, content: text }, names),
      withMessageIds ? `message ${row._id}` : undefined,
    );
    if (used + post.length > PEOPLE_SAID_MAX_CHARS) break;
    posts.push(post);
    used += post.length + 2;
  }
  const turnLine =
    withMessageIds && turnMessage
      ? `The message that started this turn: message ${turnMessage._id}.`
      : "";
  const peopleSaid =
    posts.length > 0 ? [PEOPLE_SAID_HEADING, ...posts.reverse()] : [];
  return [...peopleSaid, turnLine].filter((block) => block !== "").join("\n\n");
}
