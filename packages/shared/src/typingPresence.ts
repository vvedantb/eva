import { collectQuestionSteps } from "./chatRows";
import { parseActivitySteps } from "./utils/parseActivitySteps";

/** After this long with no keystroke, the person has stopped typing. */
export const TYPING_TIMEOUT_MS = 3000;

/** The presence room of a chat composer. */
export function chatTypingRoom(conversationId: string): string {
  return `typing:chat:${conversationId}`;
}

/** The presence room of a task's comment box. */
export function taskTypingRoom(taskId: string): string {
  return `typing:task:${taskId}`;
}

/** The presence room of a reply box under one comment. */
export function taskReplyTypingRoom(parentCommentId: string): string {
  return `typing:task-comment:${parentCommentId}`;
}

export interface TypingUser {
  userId: string;
  firstName: string;
}

type PresenceMember = { userId: string; online: boolean; data?: unknown };

function typingData(
  data: unknown,
): { isTyping: boolean; firstName: string } | null {
  if (typeof data !== "object" || data === null) return null;
  if (!("isTyping" in data) || !("firstName" in data)) return null;
  const { isTyping, firstName } = data;
  return typeof isTyping === "boolean" && typeof firstName === "string"
    ? { isTyping, firstName }
    : null;
}

/** The other online members of a room whose presence data says they are typing (never `selfId`). */
export function typingUsersFrom(
  members: readonly PresenceMember[] | undefined,
  selfId: string | undefined,
): TypingUser[] {
  const users: TypingUser[] = [];
  for (const member of members ?? []) {
    if (member.userId === selfId || !member.online) continue;
    const data = typingData(member.data);
    if (data?.isTyping)
      users.push({ userId: member.userId, firstName: data.firstName });
  }
  return users;
}

/**
 * The indicator's words, as parts so the web can mark each name as personal
 * data: "Ada is typing", "Ada and Bo are typing", "Ada and 2 others are typing".
 */
export function typingLabelParts(
  users: readonly TypingUser[],
): Array<{ name: string } | { text: string }> {
  const [first = "Someone", second = "Someone"] = users.map(
    (user) => user.firstName,
  );
  if (users.length <= 1) return [{ name: first }, { text: " is typing" }];
  if (users.length === 2)
    return [
      { name: first },
      { text: " and " },
      { name: second },
      { text: " are typing" },
    ];
  return [
    { name: first },
    { text: ` and ${users.length - 1} others are typing` },
  ];
}

/**
 * The typing flag for one composer: `activity(roomId)` on each keystroke sends
 * "typing" on the rising edge only and "stopped" after `TYPING_TIMEOUT_MS` of
 * quiet; `stop()` sends "stopped" at once (on send, or leaving the screen).
 * Moving to another room stops the old one first.
 */
export function createTypingSignal(
  send: (roomId: string, isTyping: boolean) => void,
) {
  let room: string | null = null;
  let timer: ReturnType<typeof setTimeout> | null = null;
  const stop = () => {
    if (timer) clearTimeout(timer);
    timer = null;
    if (room !== null) send(room, false);
    room = null;
  };
  const activity = (roomId: string) => {
    if (room !== roomId) {
      stop();
      room = roomId;
      send(roomId, true);
    }
    if (timer) clearTimeout(timer);
    timer = setTimeout(stop, TYPING_TIMEOUT_MS);
  };
  return { activity, stop };
}

/** The bot's place among a chat's typers (`chatTypers`); it never collides with a user id. */
export const BOT_TYPER_ID = "bot";

/** The typing bubble shows this many avatars; past it, the last slot is "+N". */
export const TYPING_BUBBLE_MAX_AVATARS = 3;

/**
 * Who the typing bubble at the bottom of a chat stands for: the teammates
 * typing, then the bot (Eva, Ave) while its live turn shows nothing yet.
 */
export function chatTypers(
  users: readonly TypingUser[],
  botName: string | null,
): TypingUser[] {
  return botName === null
    ? [...users]
    : [...users, { userId: BOT_TYPER_ID, firstName: botName }];
}

/**
 * The typing bubble's avatars: none when only the bot types (its replies
 * carry no avatar), else up to `TYPING_BUBBLE_MAX_AVATARS`, the last one
 * "+N" when more type.
 */
export function typingBubbleAvatars(typers: readonly TypingUser[]): {
  shown: TypingUser[];
  more: number;
} {
  if (!typers.some((typer) => typer.userId !== BOT_TYPER_ID)) {
    return { shown: [], more: 0 };
  }
  if (typers.length <= TYPING_BUBBLE_MAX_AVATARS) {
    return { shown: [...typers], more: 0 };
  }
  const shown = typers.slice(0, TYPING_BUBBLE_MAX_AVATARS - 1);
  return { shown, more: typers.length - shown.length };
}

/** The typing bubble's words for screen readers: "Ada and Eva are typing". */
export function typingAnnouncement(typers: readonly TypingUser[]): string {
  return typingLabelParts(typers)
    .map((part) => ("name" in part ? part.name : part.text))
    .join("");
}

/**
 * Whether a live assistant turn shows as the typing bubble, not as its
 * message: in a bubble chat (Eva's coordinator chat, Ave) the whole turn,
 * until it asks you something; in any other chat only until its first step
 * or word, so a session's steps still show as they come.
 */
export function liveTurnShowsTypingBubble({
  bubbleChat,
  activity,
  text,
}: {
  bubbleChat: boolean;
  activity: string | undefined;
  text: string | undefined;
}): boolean {
  const steps = parseActivitySteps(activity) ?? [];
  if (bubbleChat) return collectQuestionSteps(steps).length === 0;
  return steps.length === 0 && !text;
}
