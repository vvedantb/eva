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
};

/**
 * A message no person typed (MCP sends, automations, PR-watch and project
 * wake-ups, coordinator ↔ task messages), from the sender stored on the row.
 * The one rule for the chat (`isSystemSentMessage`) and the Queued panel.
 */
export function isAutomaticSend(
  message: Pick<
    ChatUserAttribution,
    | "sentViaOrchestrator"
    | "orchestratorNotification"
    | "systemSender"
    | "coordinatorLink"
  >,
): boolean {
  return (
    message.sentViaOrchestrator === true ||
    message.orchestratorNotification === true ||
    message.systemSender !== undefined ||
    message.coordinatorLink !== undefined
  );
}

/**
 * A row that shows as a centered system line, not a bubble: a user-role row
 * no person typed (`isAutomaticSend`).
 */
export function isSystemSentMessage(message: ChatUserAttribution): boolean {
  return message.role === "user" && isAutomaticSend(message);
}

/** The fields of a chat row that decide whether it folds, and into which line. */
export type FoldableChatRow = ChatUserAttribution & {
  errorType?: string;
  pendingQuestion?: string;
  sentToTask?: { taskId: string };
  coordinatorLink?: { direction: string; taskId: string };
};

/**
 * An automatic line that folds into the "N updates" row: sends to and from
 * tasks and status lines. Failures, alerts,
 * questions, full Eva replies and people's messages never fold.
 */
export function foldsIntoUpdates(row: FoldableChatRow): boolean {
  return (
    row.isSystemAlert !== true &&
    row.errorType === undefined &&
    row.pendingQuestion === undefined &&
    isSystemSentMessage(row)
  );
}

/**
 * All automatic rows about one task in a project coordinator chat: the
 * coordinator's sends to it and its reports. Oldest first.
 */
export type TaskThread<TMessage> = {
  rows: [TMessage, ...TMessage[]];
};

/** The fields of a row that can name its task, typed by the caller's id type. */
export type TaskThreadRow<TTaskId extends string> = {
  sentToTask?: { taskId: TTaskId };
  coordinatorLink?: { direction: string; taskId: TTaskId };
};

/**
 * The task a row in a coordinator chat is about: a send to a task or a
 * task's report. Rows in a task's own chat (`to_task`) have none, so a task
 * chat never groups into threads.
 */
export function threadTaskId<TTaskId extends string>(
  row: TaskThreadRow<TTaskId>,
): TTaskId | undefined {
  if (row.sentToTask !== undefined) return row.sentToTask.taskId;
  return row.coordinatorLink?.direction === "to_coordinator"
    ? row.coordinatorLink.taskId
    : undefined;
}

/** The task a thread is about: the first row that names it. */
export function taskThreadTaskId<TTaskId extends string>(thread: {
  rows: ReadonlyArray<TaskThreadRow<TTaskId>>;
}): TTaskId | undefined {
  for (const row of thread.rows) {
    const taskId = threadTaskId(row);
    if (taskId !== undefined) return taskId;
  }
  return undefined;
}

/**
 * The prompt of an automatic "[project-update]" coordinator turn. The chat
 * never draws it (`visibleChatMessages`); only Eva's reply shows.
 */
export function isProjectUpdate(
  row: Pick<ChatUserAttribution, "role" | "systemSender">,
): boolean {
  return row.role === "user" && row.systemSender?.kind === "projectUpdate";
}

function findTaskThreads<TMessage extends FoldableChatRow>(
  messages: ReadonlyArray<TMessage>,
): Map<string, TaskThread<TMessage>> {
  const threads = new Map<string, TaskThread<TMessage>>();
  for (const message of messages) {
    if (!foldsIntoUpdates(message)) continue;
    const taskId = threadTaskId(message);
    if (taskId === undefined) continue;
    const thread = threads.get(taskId);
    if (thread) thread.rows.push(message);
    else threads.set(taskId, { rows: [message] });
  }
  return threads;
}

/**
 * How a chat's automatic rows show:
 * - Rows about one task make one thread row (`TaskThread`), drawn at the
 *   task's latest row (`threads`); its other rows are `hidden`.
 * - Other automatic rows (`foldsIntoUpdates`) fold in runs of two or more
 *   into one "N updates · View" row (`byLastId`), drawn at the run's last
 *   row; the others are `hidden`. A thread row or a row that never folds ends
 *   the run; dividers (a new day, the "NEW" line) do not, so the row draws
 *   them above itself (`foldDividerRow`).
 *
 * The latest or last row is the one a split transcript (older turns not
 * loaded yet) always has.
 */
export function findUpdateFolds<
  TId extends string,
  TMessage extends FoldableChatRow & { _id: TId },
>(
  messages: ReadonlyArray<TMessage>,
): {
  byLastId: Map<TId, TMessage[]>;
  threads: Map<TId, TaskThread<TMessage>>;
  hidden: Set<TId>;
} {
  const byLastId = new Map<TId, TMessage[]>();
  const threads = new Map<TId, TaskThread<TMessage>>();
  const hidden = new Set<TId>();
  const inThread = new Set<TId>();
  for (const thread of findTaskThreads(messages).values()) {
    const latest = thread.rows[thread.rows.length - 1];
    if (!latest) continue;
    threads.set(latest._id, thread);
    for (const row of thread.rows) {
      inThread.add(row._id);
      if (row._id !== latest._id) hidden.add(row._id);
    }
  }
  let run: TMessage[] = [];
  const close = () => {
    const last = run[run.length - 1];
    if (last && run.length > 1) {
      byLastId.set(last._id, run);
      for (const message of run) {
        if (message._id !== last._id) hidden.add(message._id);
      }
    }
    run = [];
  };
  for (const message of messages) {
    if (hidden.has(message._id)) continue;
    if (!inThread.has(message._id) && foldsIntoUpdates(message)) {
      run.push(message);
    } else {
      close();
    }
  }
  close();
  return { byLastId, threads, hidden };
}

/**
 * "Messaged" or "Message from": the text before a task thread line's name,
 * from its newest row (Eva's send or the task's report).
 */
export function taskThreadPrefix(
  thread: TaskThread<FoldableChatRow>,
): string {
  const latest = thread.rows[thread.rows.length - 1] ?? thread.rows[0];
  return conversationLinePrefix(conversationOpener(latest));
}

/** One message of an expanded task thread. */
export type TaskThreadEntry = {
  id: string;
  sender: ViewedMessageSender;
  content: string;
  at?: number;
};

/**
 * An expanded task thread as a short conversation, oldest first: the task's
 * reports under its label and Eva's sends as Eva.
 */
export function taskThreadEntries(
  thread: TaskThread<
    FoldableChatRow & { _id: string; content: string; timestamp?: number }
  >,
  taskLabel: string,
): TaskThreadEntry[] {
  return thread.rows.map((row) => ({
    id: row._id,
    sender:
      row.coordinatorLink?.direction === "to_coordinator"
        ? { kind: "task", label: taskLabel }
        : systemMessageSender(row),
    content: row.content,
    at: row.timestamp,
  }));
}

/** The first row of a fold that a divider sits on; it shows above the fold. */
export function foldDividerRow<TMessage extends { _id: string }>(
  rows: ReadonlyArray<TMessage>,
  dividerIds: ReadonlySet<string>,
): TMessage | undefined {
  return rows.find((row) => dividerIds.has(row._id));
}

/**
 * Who opened a coordinator ↔ task conversation line:
 * - `messaged`: Eva sent the task a message (the copy in Eva's chat).
 * - `fromTask`: the task reported to Eva (in Eva's chat).
 * - `fromCoordinator`: Eva messaged this task (in the task's chat).
 */
export type ConversationOpener = "messaged" | "fromTask" | "fromCoordinator";

/**
 * One centered line in a chat for one or more automatic rows.
 * - `conversation`: consecutive messages to and from one task. Its view is
 *   the whole coordinator ↔ task conversation.
 * - `single`: any other automatic row (PR checks, automations, MCP sends).
 */
export type SystemLine<TMessage> =
  | {
      kind: "conversation";
      opener: ConversationOpener;
      rows: [TMessage, ...TMessage[]];
    }
  | { kind: "single"; row: TMessage };

function conversationTaskId(row: FoldableChatRow): string | undefined {
  return row.sentToTask?.taskId ?? row.coordinatorLink?.taskId;
}

function conversationOpener(row: FoldableChatRow): ConversationOpener {
  if (row.sentToTask !== undefined) return "messaged";
  return row.coordinatorLink?.direction === "to_task"
    ? "fromCoordinator"
    : "fromTask";
}

function openConversation<TMessage extends FoldableChatRow>(
  lines: ReadonlyArray<SystemLine<TMessage>>,
  taskId: string,
): Extract<SystemLine<TMessage>, { kind: "conversation" }> | undefined {
  const last = lines[lines.length - 1];
  return last?.kind === "conversation" &&
    conversationTaskId(last.rows[0]) === taskId
    ? last
    : undefined;
}

/**
 * The lines a run of automatic rows shows, in order. Consecutive messages to
 * and from one task make one conversation line. The "N updates" fold counts
 * these lines.
 */
export function systemLines<TMessage extends FoldableChatRow>(
  rows: ReadonlyArray<TMessage>,
): SystemLine<TMessage>[] {
  const lines: SystemLine<TMessage>[] = [];
  for (const row of rows) {
    const taskId = conversationTaskId(row);
    const open = taskId === undefined ? undefined : openConversation(lines, taskId);
    if (open) {
      open.rows.push(row);
    } else if (taskId !== undefined) {
      lines.push({
        kind: "conversation",
        opener: conversationOpener(row),
        rows: [row],
      });
    } else {
      lines.push({ kind: "single", row });
    }
  }
  return lines;
}

/** A stable key for a line: the id of its first row. */
export function systemLineKey<TMessage extends { _id: string }>(
  line: SystemLine<TMessage>,
): string {
  return line.kind === "conversation" ? line.rows[0]._id : line.row._id;
}

/** "Messaged" or "Message from": the text before a conversation line's name. */
export function conversationLinePrefix(opener: ConversationOpener): string {
  return opener === "messaged" ? "Messaged" : "Message from";
}

export const VIEW_CONVERSATION_LABEL = "View conversation";

/** "5 updates": the text of a fold row. */
export function updateFoldLabel(count: number): string {
  return `${count} updates`;
}

export const UPDATE_FOLD_EXPAND_LABEL = "View";
export const UPDATE_FOLD_COLLAPSE_LABEL = "Hide";

/** The line a system-sent message shows when no coordinator link names it. */
export function systemMessageLabel(
  message: Pick<
    ChatUserAttribution,
    "orchestratorNotification" | "systemSender"
  >,
): string {
  const sender = message.systemSender;
  if (sender?.kind === "ave") return `Message from ${BUBBLE_CHAT_NAME.ave}`;
  if (sender?.kind === "agent") return `Message from ${sender.name}`;
  if (sender?.kind === "prCheck") return "PR check update";
  if (sender?.kind === "automation") return `Automation: ${sender.name}`;
  return message.orchestratorNotification === true
    ? "Agent update"
    : "Message via MCP";
}

export const VIEW_MESSAGE_LABEL = "View message";

/**
 * Who a read-only message under "View message" is from. All sit on the left.
 * - `eva`: Eva's sender row (mark and "Eva") over the tinted bubble.
 * - `task`: the task icon and `label` over a side bubble.
 * - `ave`: the tinted bubble, as Ave's replies; the title names Ave.
 * - `other`: a side bubble; the title names the sender (automation, PR
 *   check, MCP, another agent).
 */
export type ViewedMessageSender =
  | { kind: "eva" }
  | { kind: "task"; label: string }
  | { kind: "ave" }
  | { kind: "other" };

/** The sender of a system line's message: Eva's sends, Ave, or another sender. */
export function systemMessageSender(
  message: Pick<ChatUserAttribution, "role" | "systemSender"> & {
    sentToTask?: { taskId: string };
  },
): ViewedMessageSender {
  if (message.role === "assistant" || message.sentToTask !== undefined) {
    return { kind: "eva" };
  }
  return message.systemSender?.kind === "ave"
    ? { kind: "ave" }
    : { kind: "other" };
}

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

/**
 * The person who posted `message`, or undefined when no person typed it (Eva,
 * Ave, tasks, agents, system lines). The one test of "a person posted" for
 * the Eva name row (`hasMultiplePeople`) and a project chat's wake rule
 * (`sessionChats.posterIds`).
 */
export function chatPosterId<TUserId extends string>(
  message: ChatUserAttribution<TUserId>,
): TUserId | undefined {
  if (
    message.role !== "user" ||
    message.isSystemAlert === true ||
    message.systemSender !== undefined ||
    isSystemSentMessage(message)
  ) {
    return undefined;
  }
  return message.userId;
}

/** How many people have posted in a chat: Eva and system lines do not count. */
export type ChatPeople = "one" | "many";

/** `many` when the ids hold more than one distinct person. */
export function chatPeople(
  posterIds: Iterable<string | undefined>,
): ChatPeople {
  const people = new Set<string>();
  for (const id of posterIds) if (id !== undefined) people.add(id);
  return people.size > 1 ? "many" : "one";
}

/**
 * A chat's stored posters with `posterId` added, kept to the first two
 * distinct people: enough to tell `one` from `many` (`chatPeople`).
 */
export function withChatPoster<TUserId extends string>(
  posterIds: readonly TUserId[],
  posterId: TUserId,
): TUserId[] {
  if (posterIds.includes(posterId) || posterIds.length >= 2) {
    return [...posterIds];
  }
  return [...posterIds, posterId];
}

/** Whether more than one person has posted (`chatPosterId`). */
export function hasMultiplePeople(
  messages: ReadonlyArray<ChatUserAttribution>,
): boolean {
  return chatPeople(messages.map(chatPosterId)) === "many";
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
