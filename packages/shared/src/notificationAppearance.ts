import type { Doc } from "@eva/backend";

export type NotificationTone =
  | "primary"
  | "success"
  | "warning"
  | "destructive"
  | "secondary"
  | "muted";

export type NotificationIconName =
  | "Check"
  | "UserPlus"
  | "Progress"
  | "Message"
  | "Pencil"
  | "MessageReply"
  | "At"
  | "InfoCircle"
  | "Archive"
  | "GitMerge"
  | "GitPullRequestClosed"
  | "MessageQuestion";

export type NotificationAppearance = {
  icon: NotificationIconName;
  label: string;
  tone: NotificationTone;
};

type AppearanceInput = Pick<Doc<"notifications">, "type" | "title" | "message">;

const TYPE_APPEARANCE: Record<
  Doc<"notifications">["type"],
  NotificationAppearance
> = {
  task_complete: { icon: "Check", label: "Task Done", tone: "success" },
  task_assigned: { icon: "UserPlus", label: "Assigned", tone: "warning" },
  status_changed: { icon: "Progress", label: "Status", tone: "secondary" },
  changes_requested: { icon: "Pencil", label: "Changes", tone: "warning" },
  thread_reply: { icon: "MessageReply", label: "Reply", tone: "primary" },
  thread_answer: { icon: "MessageReply", label: "Answer", tone: "primary" },
  mention: { icon: "At", label: "Mention", tone: "primary" },
  decision: { icon: "MessageQuestion", label: "Decision", tone: "warning" },
  system: { icon: "InfoCircle", label: "System", tone: "muted" },
  session_archived: { icon: "Archive", label: "Archived", tone: "secondary" },
  routed_question: {
    icon: "MessageQuestion",
    label: "Question",
    tone: "primary",
  },
};

const PR_MERGED: NotificationAppearance = {
  icon: "GitMerge",
  label: "PR Merged",
  tone: "success",
};
const PR_CLOSED: NotificationAppearance = {
  icon: "GitPullRequestClosed",
  label: "PR Closed",
  tone: "secondary",
};

function haystack(notification: AppearanceInput): string {
  return `${notification.title} ${notification.message ?? ""}`.toLowerCase();
}

export function getNotificationAppearance(
  notification: AppearanceInput,
): NotificationAppearance {
  if (notification.type === "session_archived") {
    const text = haystack(notification);
    if (/\bmerged\b/.test(text)) return PR_MERGED;
    if (/\bclosed\b/.test(text)) return PR_CLOSED;
  }
  return TYPE_APPEARANCE[notification.type];
}
