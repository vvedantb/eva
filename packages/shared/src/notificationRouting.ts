import type { Doc } from "@eva/backend";

export type NotificationType = Doc<"notifications">["type"];
type Urgency = NonNullable<Doc<"notifications">["urgency"]>;

export type NotificationEmail = "instant" | "digest" | "none";

export type NotificationRoute = {
  toast: boolean;
  push: boolean;
  email: NotificationEmail;
};

export const NOTIFICATION_ROUTES: Record<NotificationType, NotificationRoute> =
  {
    mention: { toast: true, push: true, email: "instant" },
    routed_question: {
      toast: true,
      push: true,
      email: "instant",
    },
    thread_answer: {
      toast: true,
      push: true,
      email: "digest",
    },
    thread_reply: {
      toast: true,
      push: true,
      email: "digest",
    },
    task_assigned: {
      toast: true,
      push: true,
      email: "instant",
    },
    changes_requested: {
      toast: true,
      push: false,
      email: "none",
    },
    task_complete: {
      toast: false,
      push: false,
      email: "none",
    },
    status_changed: {
      toast: false,
      push: false,
      email: "digest",
    },
    session_archived: {
      toast: false,
      push: false,
      email: "none",
    },
    decision: { toast: true, push: true, email: "digest" },
    system: { toast: true, push: false, email: "digest" },
  };

export type RoutableNotification = {
  type: NotificationType;
  urgency?: Urgency;
  chatTarget?: string;
};

function isChatMention(notification: RoutableNotification): boolean {
  return notification.type === "mention";
}

export function isAwaitingRouting(notification: RoutableNotification): boolean {
  return isChatMention(notification) && notification.urgency === undefined;
}

export function notificationToasts(notification: RoutableNotification): boolean {
  if (notification.urgency === "low") return false;
  if (notification.urgency === "high") return true;
  return NOTIFICATION_ROUTES[notification.type].toast;
}

export function notificationPushes(notification: RoutableNotification): boolean {
  if (notification.urgency === "low") return false;
  if (notification.urgency === "high") return true;
  return NOTIFICATION_ROUTES[notification.type].push;
}

export function notificationEmail(
  notification: RoutableNotification,
): NotificationEmail {
  if (notification.urgency === "low") return "none";
  if (notification.urgency === "high") return "instant";
  if (notification.urgency === "normal" && isChatMention(notification)) {
    return "digest";
  }
  return NOTIFICATION_ROUTES[notification.type].email;
}

type StoredNotificationPrefs = Doc<"users">["notificationPrefs"];

export type NotificationPrefs = {
  email: boolean;
  push: boolean;
  productUpdates: boolean;
};

export function resolveNotificationPrefs(
  prefs: StoredNotificationPrefs,
): NotificationPrefs {
  return {
    email: prefs?.email ?? true,
    push: prefs?.push ?? true,
    productUpdates: prefs?.productUpdates ?? false,
  };
}

export function notificationEmailFor(
  notification: RoutableNotification,
  emailOn: boolean,
): NotificationEmail {
  return emailOn ? notificationEmail(notification) : "none";
}

/** A mention that requests something: it waits for its person until they answer the asker or dismiss it. */
export function isAsk(notification: RoutableNotification): boolean {
  return isChatMention(notification) && notification.urgency === "high";
}

/** An ask, or a mention not judged yet that may turn out to be one. */
export function waitsForReply(notification: RoutableNotification): boolean {
  return isAsk(notification) || isAwaitingRouting(notification);
}

/** Reading it settles nothing: a mention waits for a reply, a decision for the person's next post in its chat. */
export function outlastsReading(notification: RoutableNotification): boolean {
  return waitsForReply(notification) || notification.type === "decision";
}

/** The types that can be in the Inbox: a teammate's request, or a decision an agent needs. */
export const NEEDS_YOU_TYPES = ["mention", "decision"] as const satisfies readonly NotificationType[];

export function isNeedsYouNotification(
  notification: RoutableNotification,
): boolean {
  if (notification.chatTarget === undefined) return false;
  if (isChatMention(notification)) return isAsk(notification);
  return NEEDS_YOU_TYPES.some((type) => type === notification.type);
}
