import { ownerLabel } from "./chatSourceLabel";
import { parseEvaEntityLink, parseProjectTaskHref } from "./repoPath";
import type { api, Doc, Id } from "@eva/backend";
import type { FunctionReturnType } from "convex/server";
import { getNotificationAppearance } from "./notificationAppearance";
import { splitNotificationTitle } from "./notificationTitle";

type NeedsYouRow = FunctionReturnType<typeof api.needsYou.list>[number];

/** What the row asks of the user. A row with no action only opens. */
export type InboxAction = "reply" | "answer" | "review" | "retry";

/** One Inbox line. `dismissId` is the unread notification Dismiss closes; a row without one clears when its work moves on. */
export type InboxRow = {
  key: string;
  title: string;
  detail: string | undefined;
  at: number;
  unread: boolean;
  action?: InboxAction;
  dismissId: Id<"notifications"> | undefined;
  askedBy?: Id<"users">;
  sessionId?: Id<"sessions">;
  prUrl?: string;
  href: string | undefined;
  chatTarget: string | undefined;
  threadRootId: Id<"messages"> | undefined;
  repoId: Id<"githubRepos"> | undefined;
  notice?: { type: Doc<"notifications">["type"]; title: string; message: string | undefined };
};

function inboxAction(row: NeedsYouRow): InboxAction | undefined {
  switch (row.group) {
    case "ask":
      return "reply";
    case "question":
      return "answer";
    case "review":
      return row.prUrl ? "review" : undefined;
    case "failed":
      return row.sessionId ? "retry" : undefined;
    case "update":
      return undefined;
  }
}

/** The Inbox: everything that waits on the user, newest first. */
export function inboxRows(rows: readonly NeedsYouRow[]): InboxRow[] {
  return rows
    .map((row): InboxRow => {
      const preview = row.detail ? inboxPreview(row.detail) : undefined;
      return {
        key: row.key,
        title: row.title,
        detail:
          row.group === "ask"
            ? preview
            : joinInboxLine(inboxContextLabel(row), preview, " · "),
        at: row.at,
        unread: row.notificationId !== undefined,
        action: inboxAction(row),
        dismissId: row.notificationId,
        askedBy: row.askedBy,
        sessionId: row.sessionId,
        prUrl: row.prUrl,
        href: row.href,
        chatTarget: row.chatTarget,
        threadRootId: row.threadRootId,
        repoId: row.repoId,
      };
    })
    .sort((a, b) => b.at - a.at);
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

function inboxContextLabel(row: {
  source: "project" | "quick_task" | "session";
  projectTitle?: string;
  numId?: number;
}): string {
  const number = row.numId !== undefined ? `#${row.numId}` : undefined;
  if (row.source === "project") {
    return `${row.projectTitle ?? "Project"} · ${number ?? "Eva"}`;
  }
  return ownerLabel(row.source, row.numId);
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

export function inboxHistoryRow(n: Doc<"notifications">): InboxRow {
  const { subject, event } = splitNotificationTitle(n);
  const preview = n.message ? inboxPreview(n.message) : event;
  return {
    key: `notification:${n._id}`,
    title: subject || n.title,
    detail: joinInboxLine(getNotificationAppearance(n).label, preview, " · "),
    at: n.createdAt,
    unread: !n.read,
    dismissId: n.read ? undefined : n._id,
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

function joinInboxLine(
  first: string | undefined,
  second: string | undefined,
  separator: string,
): string | undefined {
  if (!first) return second;
  if (!second) return first;
  return opensWith(second, first) ? second : `${first}${separator}${second}`;
}
