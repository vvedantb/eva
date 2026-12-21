import type { NeedsYouGroup } from "./needsYou";
import { ownerLabel } from "./chatSourceLabel";
import { parseEvaEntityLink, parseProjectTaskHref } from "./repoPath";
import type { api, Doc, Id } from "@eva/backend";
import type { FunctionReturnType } from "convex/server";
import { getNotificationAppearance } from "./notificationAppearance";
import { splitNotificationTitle } from "./notificationTitle";

export const INBOX_GROUPS = ["holding", "waiting", "new"] as const;
export type InboxGroup = (typeof INBOX_GROUPS)[number];

type NeedsYouRow = FunctionReturnType<typeof api.needsYou.list>[number];

export function needsYouInboxRow(row: NeedsYouRow) {
  const fromNotification = row.notificationId !== undefined;
  return {
    key: row.chatKey,
    group: inboxGroupForNeedsYou(row.group, fromNotification),
    kind: "chat" as const,
    contextLabel: inboxContextLabel(row),
    title: row.title,
    preview: row.detail ? inboxPreview(row.detail) : undefined,
    at: row.at,
    unread: fromNotification,
    action: inboxActionForNeedsYou(row),
    notificationId: row.notificationId,
    sessionId: row.sessionId,
    prUrl: row.prUrl,
    href: row.href,
    chatTarget: row.chatTarget,
    threadRootId: row.threadRootId,
    repoId: row.repoId,
  };
}

export const INBOX_GROUP_LABELS: Record<InboxGroup, string> = {
  holding: "Holding up work",
  waiting: "Waiting on you",
  new: "New since you looked",
};

export type InboxRowKind = "chat" | "alert";

export type InboxAction = "answer" | "review" | "retry";

export function inboxGroupForNeedsYou(
  group: NeedsYouGroup,
  fromNotification: boolean,
): InboxGroup {
  if (fromNotification || group === "review") return "waiting";
  return "holding";
}

export function inboxActionForNeedsYou(row: {
  group: NeedsYouGroup;
  prUrl?: string;
  sessionId?: string;
}): InboxAction | undefined {
  if (row.group === "question") return "answer";
  if (row.group === "review") return row.prUrl ? "review" : undefined;
  return row.sessionId !== undefined ? "retry" : undefined;
}

export type MergeableInboxRow = {
  key: string;
  group: InboxGroup;
  kind: InboxRowKind;
  at: number;
  preview?: string;
};

export function mergeInboxRows<Row extends MergeableInboxRow>(
  rows: readonly Row[],
): Row[] {
  const byKey = new Map<string, Row>();
  for (const row of rows) {
    const kept = byKey.get(row.key);
    if (!kept) {
      byKey.set(row.key, row);
      continue;
    }
    const [winner, other] = ranksBefore(row, kept) ? [row, kept] : [kept, row];
    byKey.set(
      row.key,
      other.at > winner.at && other.preview !== undefined
        ? { ...winner, at: other.at, preview: other.preview }
        : winner,
    );
  }
  return [...byKey.values()].sort(
    (a, b) => groupRank(a.group) - groupRank(b.group) || b.at - a.at,
  );
}

function groupRank(group: InboxGroup): number {
  return INBOX_GROUPS.indexOf(group);
}

function ranksBefore(a: MergeableInboxRow, b: MergeableInboxRow): boolean {
  const byGroup = groupRank(a.group) - groupRank(b.group);
  if (byGroup !== 0) return byGroup < 0;
  if (a.kind !== b.kind) return a.kind === "chat";
  return a.at > b.at;
}

export function groupInboxRows<Row extends { group: InboxGroup }>(
  rows: readonly Row[],
): Array<{ group: InboxGroup; label: string; rows: Row[] }> {
  return INBOX_GROUPS.flatMap((group) => {
    const inGroup = rows.filter((row) => row.group === group);
    return inGroup.length > 0
      ? [{ group, label: INBOX_GROUP_LABELS[group], rows: inGroup }]
      : [];
  });
}

export const INBOX_PREVIEW_LENGTH = 140;

export function inboxPreview(text: string): string {
  const plain = text
    .replace(/```[\s\S]*?```/g, " ")
    .replace(/!\[[^\]]*\]\([^)]*\)/g, " ")
    .replace(/\[([^\]]*)\]\([^)]*\)/g, "$1")
    .replace(/^\s{0,3}(#{1,6}|>|[-*+]|\d+\.)\s+/gm, "")
    .replace(/(\*\*|__|~~|`)/g, "")
    .replace(/\s+/g, " ")
    .trim();
  return plain.length > INBOX_PREVIEW_LENGTH
    ? `${plain.slice(0, INBOX_PREVIEW_LENGTH - 1).trimEnd()}…`
    : plain;
}

export const INBOX_NEW_COUNT_CAP = 9;

export function inboxNewCountLabel(count: number): string {
  return count > INBOX_NEW_COUNT_CAP ? `${INBOX_NEW_COUNT_CAP}+ new` : `${count} new`;
}

export function inboxContextLabel(row: {
  source: "project" | "quick_task" | "session" | "alert";
  projectTitle?: string;
  numId?: number;
  contextLabel?: string;
}): string {
  const number = row.numId !== undefined ? `#${row.numId}` : undefined;
  if (row.source === "project") {
    return `${row.projectTitle ?? "Project"} · ${number ?? "Eva"}`;
  }
  if (row.source === "alert") return row.contextLabel ?? "Notification";
  return ownerLabel(row.source, row.numId);
}

export type InboxDoneTarget<ChatId, NotificationId> =
  | { kind: "chat"; chatId: ChatId; notificationId?: NotificationId }
  | { kind: "notification"; notificationId: NotificationId };

export function inboxDoneTarget<ChatId, NotificationId>(row: {
  doneChatId?: ChatId;
  notificationId?: NotificationId;
}): InboxDoneTarget<ChatId, NotificationId> | undefined {
  if (row.doneChatId !== undefined) {
    return { kind: "chat", chatId: row.doneChatId, notificationId: row.notificationId };
  }
  if (row.notificationId !== undefined) {
    return { kind: "notification", notificationId: row.notificationId };
  }
  return undefined;
}

export type InboxChatRef =
  | { kind: "session"; numId: number }
  | { kind: "task"; numId: number }
  | { kind: "project"; numId: number };

export function inboxChatRefFromHref(href: string): InboxChatRef | undefined {
  const link = parseEvaEntityLink(href, "");
  if (!link) return undefined;
  if (link.section === "sessions") return { kind: "session", numId: link.numId };
  if (link.section === "quick-tasks") return { kind: "task", numId: link.numId };
  if (link.section !== "projects") return undefined;
  const task = parseProjectTaskHref(href);
  return task !== null ? { kind: "task", numId: task.taskNumId } : { kind: "project", numId: link.numId };
}

export function inboxHistoryRow(n: Doc<"notifications">): {
  key: string;
  group: "new";
  kind: "alert";
  contextLabel: string;
  title: string;
  preview: string | undefined;
  at: number;
  unread: boolean;
  notificationId: Id<"notifications"> | undefined;
  href: string | undefined;
  chatTarget: string | undefined;
  threadRootId: Id<"messages"> | undefined;
  repoId: Id<"githubRepos"> | undefined;
  notice: { type: Doc<"notifications">["type"]; title: string; message: string | undefined };
} {
  const { subject, event } = splitNotificationTitle(n);
  return {
    key: `notification:${n._id}`,
    group: "new",
    kind: "alert",
    contextLabel: getNotificationAppearance(n).label,
    title: subject || n.title,
    preview: n.message ? inboxPreview(n.message) : event,
    at: n.createdAt,
    unread: !n.read,
    notificationId: n.archivedAt === undefined ? n._id : undefined,
    href: n.href,
    chatTarget: n.chatTarget,
    threadRootId: n.threadRootId,
    repoId: n.repoId,
    notice: { type: n.type, title: n.title, message: n.message },
  };
}

function opensWith(text: string, lead: string): boolean {
  return text.toLowerCase().startsWith(lead.toLowerCase());
}

export function joinInboxLine(
  first: string | undefined,
  second: string | undefined,
  separator: string,
): string | undefined {
  if (!first) return second;
  if (!second) return first;
  return opensWith(second, first) ? second : `${first}${separator}${second}`;
}
