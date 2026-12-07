import type { Doc } from "../_generated/dataModel";
import type { QueryCtx } from "../_generated/server";
import { resolveChatParent } from "../_chat/chatParent";
import { chatLogDigestMarkdown } from "../chatLog";
import type { ChatRef } from "../_validators/shapes";

const RECENT_USER_MESSAGES = 30;
const MESSAGE_CHARS = 1_000;
const MESSAGES_BUDGET = 6_000;

function chatEntityId(owner: ChatRef): string {
  switch (owner.kind) {
    case "session":
      return owner.sessionId;
    case "task":
      return owner.taskId;
    case "project":
      return owner.projectId;
  }
}

function isUserWritten(message: Doc<"messages">): boolean {
  return (
    message.isSystemAlert !== true &&
    message.isSyntheticTurn !== true &&
    message.content.trim().length > 0
  );
}

function clip(text: string): string {
  const trimmed = text.trim();
  return trimmed.length <= MESSAGE_CHARS
    ? trimmed
    : `${trimmed.slice(0, MESSAGE_CHARS - 1)}…`;
}

/**
 * The first request plus the newest requests that fit the budget, oldest first.
 * The first message usually states the task; the newest carry the corrections.
 */
function pickRequests(
  first: Doc<"messages"> | null,
  newestFirst: Doc<"messages">[],
): string[] {
  const picked: Doc<"messages">[] = [];
  let used = first ? clip(first.content).length : 0;
  for (const message of newestFirst) {
    if (message._id === first?._id) break;
    const size = clip(message.content).length;
    if (used + size > MESSAGES_BUDGET) break;
    picked.unshift(message);
    used += size;
  }
  return [...(first ? [first] : []), ...picked].map((message) =>
    clip(message.content),
  );
}

/**
 * What the PR description reader judges the diff against: what the user asked
 * for in the chat and what the chat's Log says was decided. Empty when the chat
 * has neither, so the prompt's "no Intent, skip the unrequested check" rule
 * applies instead of the reader guessing from the PR title.
 */
export async function buildPrIntent(
  ctx: QueryCtx,
  owner: ChatRef,
): Promise<string> {
  const parentId = await resolveChatParent(
    ctx.db,
    owner.kind,
    chatEntityId(owner),
  );
  const userMessages = (order: "asc" | "desc", limit: number) =>
    parentId
      ? ctx.db
          .query("messages")
          .withIndex("by_parent_and_role", (q) =>
            q.eq("parentId", parentId).eq("role", "user"),
          )
          .order(order)
          .take(limit)
      : Promise.resolve([]);
  const [oldest, newest, log] = await Promise.all([
    userMessages("asc", 5),
    userMessages("desc", RECENT_USER_MESSAGES),
    chatLogDigestMarkdown(ctx, owner),
  ]);
  const requests = pickRequests(
    oldest.find(isUserWritten) ?? null,
    newest.filter(isUserWritten),
  );

  const sections: string[] = [];
  if (requests.length > 0) {
    sections.push(
      `### What the user asked for (chat, oldest first)\n${requests.map((text) => `- ${text.replaceAll("\n", "\n  ")}`).join("\n")}`,
    );
  }
  if (log.length > 0) {
    sections.push(`### Chat Log\n${log}`);
  }
  return sections.join("\n\n");
}
