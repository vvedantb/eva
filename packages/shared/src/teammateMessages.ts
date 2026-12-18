import { wakeMessageLines } from "./projectUpdates";

export type SystemSender =
  | { kind: "ave" }
  | { kind: "agent"; name: string }
  | { kind: "prCheck" }
  | { kind: "projectUpdate"; taskId?: string }
  | { kind: "automation"; name: string };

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

export function isQuietReply(
  message: Pick<ChatUserAttribution, "role" | "quietReply">,
): boolean {
  return message.role === "assistant" && message.quietReply === true;
}

export function isSystemSentMessage(message: ChatUserAttribution): boolean {
  if (isQuietReply(message)) return true;
  return (
    message.role === "user" &&
    (message.sentViaOrchestrator === true ||
      message.orchestratorNotification === true ||
      message.coordinatorLink !== undefined)
  );
}

export type FoldableChatRow = ChatUserAttribution & {
  errorType?: string;
  pendingQuestion?: string;
  sentToTask?: { taskId: string };
  coordinatorLink?: { direction: string; taskId: string };
};

export function foldsIntoUpdates(row: FoldableChatRow): boolean {
  return (
    row.isSystemAlert !== true &&
    row.errorType === undefined &&
    row.pendingQuestion === undefined &&
    isSystemSentMessage(row)
  );
}

export type TaskThread<TMessage> = {
  rows: [TMessage, ...TMessage[]];
};

export type TaskThreadRow<TTaskId extends string> = {
  sentToTask?: { taskId: TTaskId };
  coordinatorLink?: { direction: string; taskId: TTaskId };
  systemSender?: { kind: string; taskId?: TTaskId };
};

export function threadTaskId<TTaskId extends string>(
  row: TaskThreadRow<TTaskId>,
): TTaskId | undefined {
  if (row.sentToTask !== undefined) return row.sentToTask.taskId;
  if (row.coordinatorLink?.direction === "to_coordinator") {
    return row.coordinatorLink.taskId;
  }
  return row.systemSender?.kind === "projectUpdate"
    ? row.systemSender.taskId
    : undefined;
}

export function taskThreadTaskId<TTaskId extends string>(thread: {
  rows: ReadonlyArray<TaskThreadRow<TTaskId>>;
}): TTaskId | undefined {
  for (const row of thread.rows) {
    const taskId = threadTaskId(row);
    if (taskId !== undefined) return taskId;
  }
  return undefined;
}

function isProjectUpdate(row: FoldableChatRow): boolean {
  return row.role === "user" && row.systemSender?.kind === "projectUpdate";
}

function findTaskThreads<TMessage extends FoldableChatRow>(
  messages: ReadonlyArray<TMessage>,
): Map<string, TaskThread<TMessage>> {
  const threads = new Map<string, TaskThread<TMessage>>();
  let updateTaskId: string | undefined;
  for (const message of messages) {
    if (isProjectUpdate(message)) updateTaskId = threadTaskId(message);
    if (!foldsIntoUpdates(message)) continue;
    const taskId = isQuietReply(message)
      ? updateTaskId
      : threadTaskId(message);
    if (taskId === undefined) continue;
    const thread = threads.get(taskId);
    if (thread) thread.rows.push(message);
    else threads.set(taskId, { rows: [message] });
  }
  return threads;
}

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

function firstLine(text: string): string {
  return (
    text
      .split("\n")
      .map((line) => line.replace(/^[-*]\s+/, "").trim())
      .find((line) => line.length > 0) ?? ""
  );
}

export function taskThreadStatus(
  thread: TaskThread<FoldableChatRow & { content: string }>,
): string {
  const latest = thread.rows[thread.rows.length - 1] ?? thread.rows[0];
  return firstLine(taskThreadContent(latest));
}

function taskThreadContent(row: { content: string }): string {
  const lines = wakeMessageLines(row.content);
  return lines ? lines.join("\n") : row.content;
}

export type TaskThreadEntry = {
  id: string;
  sender: ViewedMessageSender;
  content: string;
  at?: number;
};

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
    content: taskThreadContent(row),
    at: row.timestamp,
  }));
}

export type ProjectUpdateEntry =
  | { id: string; kind: "event"; text: string }
  | { id: string; kind: "reply"; content: string };

export function projectUpdateEntries(
  updates: ReadonlyArray<ProjectUpdate<{ _id: string; content: string }>>,
): ProjectUpdateEntry[] {
  return updates.flatMap(({ update, reply }) => {
    const events = (wakeMessageLines(update.content) ?? [])
      .map((line) => line.replace(/^[-*]\s+/, "").trim())
      .filter((line) => line.length > 0);
    const entries: ProjectUpdateEntry[] = events.map((text, index) => ({
      id: `${update._id}:${index}`,
      kind: "event",
      text,
    }));
    if (reply) {
      entries.push({ id: reply._id, kind: "reply", content: reply.content });
    }
    return entries;
  });
}

export function foldDividerRow<TMessage extends { _id: string }>(
  rows: ReadonlyArray<TMessage>,
  dividerIds: ReadonlySet<string>,
): TMessage | undefined {
  return rows.find((row) => dividerIds.has(row._id));
}

export type ConversationOpener = "messaged" | "fromTask" | "fromCoordinator";

export type SystemLine<TMessage> =
  | {
      kind: "conversation";
      opener: ConversationOpener;
      rows: [TMessage, ...TMessage[]];
    }
  | { kind: "projectUpdate"; updates: [ProjectUpdate<TMessage>, ...ProjectUpdate<TMessage>[]] }
  | { kind: "single"; row: TMessage };

export type ProjectUpdate<TMessage> = { update: TMessage; reply?: TMessage };

function conversationTaskId(row: FoldableChatRow): string | undefined {
  return row.sentToTask?.taskId ?? row.coordinatorLink?.taskId;
}

function conversationOpener(row: FoldableChatRow): ConversationOpener {
  if (row.sentToTask !== undefined) return "messaged";
  return row.coordinatorLink?.direction === "to_task"
    ? "fromCoordinator"
    : "fromTask";
}

function quietReplyTo<TMessage extends FoldableChatRow>(
  rows: ReadonlyArray<TMessage>,
  index: number,
): TMessage | undefined {
  for (const row of rows.slice(index + 1)) {
    if (isProjectUpdate(row)) return undefined;
    if (isQuietReply(row)) return row;
  }
  return undefined;
}

function openConversation<TMessage extends FoldableChatRow>(
  lines: ReadonlyArray<SystemLine<TMessage>>,
  taskId: string,
): Extract<SystemLine<TMessage>, { kind: "conversation" }> | undefined {
  for (let index = lines.length - 1; index >= 0; index--) {
    const line = lines[index];
    if (line?.kind === "projectUpdate") continue;
    return line?.kind === "conversation" &&
      conversationTaskId(line.rows[0]) === taskId
      ? line
      : undefined;
  }
  return undefined;
}

export function systemLines<TMessage extends FoldableChatRow>(
  rows: ReadonlyArray<TMessage>,
): SystemLine<TMessage>[] {
  const lines: SystemLine<TMessage>[] = [];
  const pairedReplies = new Set<TMessage>();
  rows.forEach((row, index) => {
    if (pairedReplies.has(row)) return;
    const taskId = conversationTaskId(row);
    if (taskId !== undefined) {
      const open = openConversation(lines, taskId);
      if (open) {
        open.rows.push(row);
      } else {
        lines.push({
          kind: "conversation",
          opener: conversationOpener(row),
          rows: [row],
        });
      }
      return;
    }
    if (isProjectUpdate(row)) {
      const reply = quietReplyTo(rows, index);
      if (reply) pairedReplies.add(reply);
      const last = lines[lines.length - 1];
      if (last?.kind === "projectUpdate") {
        last.updates.push({ update: row, reply });
      } else {
        lines.push({ kind: "projectUpdate", updates: [{ update: row, reply }] });
      }
      return;
    }
    lines.push({ kind: "single", row });
  });
  return lines;
}

export function systemLineKey<TMessage extends { _id: string }>(
  line: SystemLine<TMessage>,
): string {
  if (line.kind === "conversation") return line.rows[0]._id;
  return line.kind === "projectUpdate"
    ? line.updates[0].update._id
    : line.row._id;
}

export function conversationLinePrefix(opener: ConversationOpener): string {
  return opener === "messaged" ? "Messaged" : "Message from";
}

export const VIEW_CONVERSATION_LABEL = "View conversation";

export const VIEW_UPDATE_LABEL = "View";

export function updateFoldLabel(count: number): string {
  return `${count} updates`;
}

export const UPDATE_FOLD_EXPAND_LABEL = "View";
export const UPDATE_FOLD_COLLAPSE_LABEL = "Hide";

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

export type ViewedMessageSender =
  | { kind: "eva" }
  | { kind: "task"; label: string }
  | { kind: "ave" }
  | { kind: "other" };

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

export const PROJECT_UPDATE_LABEL = "Project update";

export const QUIET_REPLY_LABEL = "Reply from Eva";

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

export type ChatPeople = "one" | "many";

export function chatPeople(
  posterIds: Iterable<string | undefined>,
): ChatPeople {
  const people = new Set<string>();
  for (const id of posterIds) if (id !== undefined) people.add(id);
  return people.size > 1 ? "many" : "one";
}

export function withChatPoster<TUserId extends string>(
  posterIds: readonly TUserId[],
  posterId: TUserId,
): TUserId[] {
  if (posterIds.includes(posterId) || posterIds.length >= 2) {
    return [...posterIds];
  }
  return [...posterIds, posterId];
}

export function hasMultiplePeople(
  messages: ReadonlyArray<ChatUserAttribution>,
): boolean {
  return chatPeople(messages.map(chatPosterId)) === "many";
}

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

export function firstNameFromUser(user: {
  firstName?: string | null;
  fullName?: string | null;
}): string | null {
  return user.firstName?.trim() || user.fullName?.trim().split(" ")[0] || null;
}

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
