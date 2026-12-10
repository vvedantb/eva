/** Who sent a message no person typed (stored as `systemSender`). */
export type SystemSender =
  | { kind: "ave" }
  | { kind: "agent"; name: string }
  | { kind: "prCheck" }
  | { kind: "projectUpdate" }
  | { kind: "automation"; name: string };

/** The fields of a chat message that say who sent it. */
export type ChatUserAttribution<TUserId extends string = string> = {
  role: string;
  userId?: TUserId;
  isSystemAlert?: boolean;
  coordinatorLink?: { direction: string };
  sentViaOrchestrator?: boolean;
  systemSender?: SystemSender;
  orchestratorNotification?: boolean;
  quietReply?: boolean;
};

/**
 * A coordinator reply to an automatic wake-up turn that needs nothing from
 * the person (the coordinator called `quiet_reply`). It folds into the
 * grouped "Project update" line (`findSystemLineGroups`).
 */
export function isQuietReply(
  message: Pick<ChatUserAttribution, "role" | "quietReply">,
): boolean {
  return message.role === "assistant" && message.quietReply === true;
}

/**
 * A row that shows as a centered system line, not a bubble: a user-role row
 * no person typed (MCP sends, automations, PR-watch wake-ups, coordinator ↔
 * task messages), or a quiet wake reply (`isQuietReply`).
 */
export function isSystemSentMessage(message: ChatUserAttribution): boolean {
  if (isQuietReply(message)) return true;
  return (
    message.role === "user" &&
    (message.sentViaOrchestrator === true ||
      message.orchestratorNotification === true ||
      message.coordinatorLink !== undefined)
  );
}

/** The line a system-sent message shows when no coordinator link names it. */
export function systemMessageLabel(
  message: Pick<
    ChatUserAttribution,
    "role" | "orchestratorNotification" | "systemSender" | "quietReply"
  >,
): string {
  if (isQuietReply(message)) return QUIET_REPLY_LABEL;
  const sender = message.systemSender;
  if (sender?.kind === "ave") return `Message from ${BUBBLE_CHAT_NAME.ave}`;
  if (sender?.kind === "agent") return `Message from ${sender.name}`;
  if (sender?.kind === "prCheck") return "PR check update";
  if (sender?.kind === "projectUpdate") return PROJECT_UPDATE_LABEL;
  if (sender?.kind === "automation") return `Automation: ${sender.name}`;
  return message.orchestratorNotification === true
    ? "Agent update"
    : "Message via MCP";
}

export const VIEW_MESSAGE_LABEL = "View message";

/** The coordinator's automatic wake-up turn ("[project-update] …"). */
export const PROJECT_UPDATE_LABEL = "Project update";

/** A quiet wake reply's own line inside an expanded "Project update" group. */
export const QUIET_REPLY_LABEL = "Reply from Eva";

/** Teammate user turn (not yours). Missing ids → treat as own to avoid layout flash. */
export function isOtherUserChatMessage(
  message: ChatUserAttribution,
  currentUserId: string | undefined,
): boolean {
  return (
    !message.isSystemAlert &&
    !isSystemSentMessage(message) &&
    message.role === "user" &&
    message.userId !== undefined &&
    currentUserId !== undefined &&
    message.userId !== currentUserId
  );
}

/** Sorted unique teammate ids that need a name lookup. Empty → skip the query. */
export function otherUserIdsInChat<TUserId extends string>(
  messages: ReadonlyArray<ChatUserAttribution<TUserId>>,
  currentUserId: TUserId | undefined,
): TUserId[] {
  const ids = new Set<TUserId>();
  for (const message of messages) {
    if (!isOtherUserChatMessage(message, currentUserId)) continue;
    if (message.userId === undefined) continue;
    ids.add(message.userId);
  }
  return [...ids].sort();
}

/** First name for chat labels; falls back to the first word of full name. */
export function firstNameFromUser(user: {
  firstName?: string | null;
  fullName?: string | null;
}): string | null {
  return user.firstName?.trim() || user.fullName?.trim().split(" ")[0] || null;
}

/** Each profile's first name by user id; a profile with no name is left out. */
export function firstNameByUserId<TUserId extends string>(
  users: ReadonlyArray<{
    _id: TUserId;
    firstName?: string | null;
    fullName?: string | null;
  }>,
): Map<TUserId, string> {
  const names = new Map<TUserId, string>();
  for (const user of users) {
    const name = firstNameFromUser(user);
    if (name) names.set(user._id, name);
  }
  return names;
}

/**
 * A chat whose assistant replies show as bubbles, with a typing line in place
 * of the reasoning trace: the project coordinator (Eva, unfilled, `@Eva`
 * mentions) or Manager Ave (a filled bubble of its own).
 */
export type BubbleChat = "coordinator" | "ave";

export const BUBBLE_CHAT_NAME = {
  coordinator: "Eva",
  ave: "Ave",
} satisfies Record<BubbleChat, string>;

function bubbleSender(
  message: ChatUserAttribution,
  currentUserId: string | undefined,
  assistantBubbles: boolean,
): string | undefined {
  if (message.isSystemAlert || isSystemSentMessage(message)) return undefined;
  if (message.role === "assistant") return assistantBubbles ? "eva" : undefined;
  return isOtherUserChatMessage(message, currentUserId)
    ? `user:${message.userId}`
    : "me";
}

/**
 * Runs of bubbles from one sender, as a messaging app groups them: a row that
 * `joinsNext` drops its avatar and action row; a row that `joinsPrevious`
 * drops the sender name and sits close under the one above. A divider above a
 * row (`breaksBefore`: a new day, the "NEW" line) ends the run.
 */
export function findBubbleGroups<TId extends string>(
  messages: ReadonlyArray<ChatUserAttribution & { _id: TId }>,
  options: {
    currentUserId: string | undefined;
    assistantBubbles: boolean;
    breaksBefore: ReadonlySet<TId>;
  },
): { joinsPrevious: Set<TId>; joinsNext: Set<TId> } {
  const joinsPrevious = new Set<TId>();
  const joinsNext = new Set<TId>();
  for (let i = 1; i < messages.length; i++) {
    const previous = messages[i - 1];
    const message = messages[i];
    if (!previous || !message || options.breaksBefore.has(message._id)) {
      continue;
    }
    const sender = bubbleSender(
      message,
      options.currentUserId,
      options.assistantBubbles,
    );
    if (
      sender === undefined ||
      sender !==
        bubbleSender(previous, options.currentUserId, options.assistantBubbles)
    ) {
      continue;
    }
    joinsPrevious.add(message._id);
    joinsNext.add(previous._id);
  }
  return { joinsPrevious, joinsNext };
}
