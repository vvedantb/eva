import { ownerLabel } from "./chatSourceLabel";
import { parseEvaEntityLink, parseProjectTaskHref } from "./repoPath";
import type { api, Id } from "@eva/backend";
import type { FunctionReturnType } from "convex/server";

type NeedsYouRow = FunctionReturnType<typeof api.needsYou.list>[number];

/** What the row asks of the user. A row with no action only opens. */
export type InboxAction = "reply" | "answer" | "retry";

/** One Inbox line. It stays, read or not, until it is resolved. Only a teammate's request has a `dismissId`. */
export type InboxRow = {
  key: string;
  title: string;
  detail: string | undefined;
  at: number;
  action?: InboxAction;
  dismissId: Id<"notifications"> | undefined;
  askedBy?: Id<"users">;
  sessionId?: Id<"sessions">;
  href: string | undefined;
  chatTarget: string | undefined;
  threadRootId: Id<"messages"> | undefined;
  repoId: Id<"githubRepos"> | undefined;
};

function inboxAction(row: NeedsYouRow): InboxAction | undefined {
  switch (row.group) {
    case "ask":
    case "decision":
      return "reply";
    case "question":
      return row.chatTarget ? "answer" : undefined;
    case "email":
      return undefined;
    case "failed":
      return row.sessionId ? "retry" : undefined;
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
          row.group === "ask" || row.source === "automation"
            ? preview
            : joinInboxLine(inboxContextLabel(row.source, row), preview, " · "),
        at: row.at,
        action: inboxAction(row),
        dismissId: row.group === "ask" ? row.notificationId : undefined,
        askedBy: row.askedBy,
        sessionId: row.sessionId,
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

function inboxContextLabel(
  source: "project" | "quick_task" | "session",
  row: { projectTitle?: string; numId?: number },
): string {
  const number = row.numId !== undefined ? `#${row.numId}` : undefined;
  if (source === "project") {
    return `${row.projectTitle ?? "Project"} · ${number ?? "Eva"}`;
  }
  return ownerLabel(source, row.numId);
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
