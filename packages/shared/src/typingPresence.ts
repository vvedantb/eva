import { isAvatarAccent } from "./avatarTone";
import { collectQuestionSteps } from "./chatRows";
import type { AccentColor } from "./themeTokens";
import { parseActivitySteps } from "./utils/parseActivitySteps";

export const TYPING_TIMEOUT_MS = 3000;

export function chatTypingRoom(conversationId: string): string {
  return `typing:chat:${conversationId}`;
}

export interface TypingUser {
  userId: string;
  firstName: string;
  accentColor?: AccentColor;
}

type PresenceMember = { userId: string; online: boolean; data?: unknown };

function typingData(
  data: unknown,
): (Omit<TypingUser, "userId"> & { isTyping: boolean }) | null {
  if (typeof data !== "object" || data === null) return null;
  if (!("isTyping" in data) || !("firstName" in data)) return null;
  const { isTyping, firstName } = data;
  return typeof isTyping === "boolean" && typeof firstName === "string"
    ? {
        isTyping,
        firstName,
        ...("accentColor" in data &&
        typeof data.accentColor === "string" &&
        isAvatarAccent(data.accentColor)
          ? { accentColor: data.accentColor }
          : {}),
      }
    : null;
}

export function typingUsersFrom(
  members: readonly PresenceMember[] | undefined,
  selfId: string | undefined,
): TypingUser[] {
  const users: TypingUser[] = [];
  for (const member of members ?? []) {
    if (member.userId === selfId || !member.online) continue;
    const data = typingData(member.data);
    if (!data?.isTyping) continue;
    const { isTyping: _, ...typer } = data;
    users.push({ userId: member.userId, ...typer });
  }
  return users;
}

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

export const BOT_TYPER_ID = "bot";

export const TYPING_BUBBLE_MAX_AVATARS = 3;

export function chatTypers(
  users: readonly TypingUser[],
  botName: string | null,
): TypingUser[] {
  return botName === null
    ? [...users]
    : [...users, { userId: BOT_TYPER_ID, firstName: botName }];
}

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

export function typingAnnouncement(typers: readonly TypingUser[]): string {
  return typingLabelParts(typers)
    .map((part) => ("name" in part ? part.name : part.text))
    .join("");
}

export function liveTurnShowsTypingBubble({
  bubbleChat,
  simpleActivity = false,
  activity,
  text,
}: {
  bubbleChat: boolean;
  simpleActivity?: boolean;
  activity: string | undefined;
  text: string | undefined;
}): boolean {
  const steps = parseActivitySteps(activity) ?? [];
  if (bubbleChat) return collectQuestionSteps(steps).length === 0;
  if (simpleActivity) return collectQuestionSteps(steps).length === 0 && !text;
  return steps.length === 0 && !text;
}
