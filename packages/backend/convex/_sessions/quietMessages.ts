import { chatMessageRoute, mentionsEva } from "@eva/shared";
import { previewCommentRoute } from "@eva/shared/previewComments";
import type { MutationCtx, QueryCtx } from "../_generated/server";
import type { Doc, Id } from "../_generated/dataModel";
import { stripMentionTokens } from "../_mentions/resolveDocMentions";
import { stripSkillTokens } from "../_mentions/skillToken";

/** The heading of the block that opens a turn with the people-only messages since the last turn. */
export const PEOPLE_SAID_HEADING = "People said since your last turn:";

/** The shared chat prompt rule for messages between people (every session, task and coordinator chat). */
export const PEOPLE_MESSAGES_INSTRUCTION = `

## Messages between people:
A message that @mentions only teammates, and a preview comment that does not mention you, is for the team, not for you, and starts no turn. Your next turn opens with those messages under "${PEOPLE_SAID_HEADING}". Read them as context; act on them only when a message to you asks for it. When a message @mentions you and others, answer only your part.`;

const PEOPLE_SAID_MAX_ROWS = 20;
const PEOPLE_SAID_MAX_CHARS = 4_000;
const PEOPLE_SAID_LINE_MAX_CHARS = 1_000;
const TURN_ANCHOR_SCAN = 50;
const USER_ROW_SCAN = 200;

/**
 * Stores a person's chat message as a quiet row when it `@`-mentions only
 * teammates and not `@Eva` (`chatMessageRoute`), or is a preview comment that
 * does not mention Eva (`previewCommentRoute`): it starts no turn and the
 * next woken turn sees it (`peopleSaidBlock`). `mentionedIds` is what
 * `notifyChatMentions` notified, so a non-member or a self mention counts as
 * none and Eva runs. Returns whether the row was stored.
 */
export async function postQuietPersonMessage(
  ctx: MutationCtx,
  params: {
    chatId: Id<"sessionChats">;
    userId: Id<"users">;
    mentionedIds: readonly Id<"users">[];
    row: Pick<Doc<"messages">, "content" | "attachmentStorageIds" | "annotation">;
  },
): Promise<boolean> {
  const route = params.row.annotation
    ? previewCommentRoute(params.row.content)
    : chatMessageRoute({
        mentionsEva: mentionsEva(params.row.content),
        mentionedPeople: params.mentionedIds.length,
      });
  if (route !== "quiet") return false;
  await ctx.db.insert("messages", {
    parentId: params.chatId,
    role: "user",
    ...params.row,
    timestamp: Date.now(),
    userId: params.userId,
    quiet: true,
  });
  return true;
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
 * and the turn being built, as `Name: text` lines under
 * `PEOPLE_SAID_HEADING`. The newest assistant row is this turn's placeholder,
 * which every caller of `buildSessionPrompt` has already inserted; the one
 * before it is the previous turn. Keeps the newest rows within about 20 rows
 * and 4,000 characters. Empty when there are none.
 */
export async function peopleSaidBlock(
  ctx: QueryCtx,
  chatId: Id<"sessionChats">,
): Promise<string> {
  const [current, previous] = await turnAnchors(ctx, chatId);
  if (current === undefined) return "";
  const quietRows: Doc<"messages">[] = [];
  let scanned = 0;
  for await (const row of ctx.db
    .query("messages")
    .withIndex("by_parent_and_role", (q) => {
      const userRows = q.eq("parentId", chatId).eq("role", "user");
      return previous === undefined
        ? userRows.lt("_creationTime", current._creationTime)
        : userRows
            .gt("_creationTime", previous._creationTime)
            .lt("_creationTime", current._creationTime);
    })
    .order("desc")) {
    scanned += 1;
    if (row.quiet === true) quietRows.push(row);
    if (quietRows.length === PEOPLE_SAID_MAX_ROWS || scanned >= USER_ROW_SCAN)
      break;
  }
  if (quietRows.length === 0) return "";
  const authorIds = [
    ...new Set(quietRows.flatMap((row) => (row.userId ? [row.userId] : []))),
  ];
  const authors = await Promise.all(authorIds.map((id) => ctx.db.get(id)));
  const names = new Map<Id<"users">, string>();
  for (const author of authors) {
    if (author) names.set(author._id, author.fullName?.trim() || "Someone");
  }
  const lines: string[] = [];
  let used = 0;
  for (const row of quietRows) {
    const text = peopleSaidText(row.content);
    if (!text) continue;
    const line = `${(row.userId && names.get(row.userId)) || "Someone"}: ${text}`;
    if (used + line.length > PEOPLE_SAID_MAX_CHARS) break;
    lines.push(line);
    used += line.length + 1;
  }
  if (lines.length === 0) return "";
  return [PEOPLE_SAID_HEADING, ...lines.reverse()].join("\n");
}
