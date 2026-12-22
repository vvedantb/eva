import type { Doc } from "@eva/backend";

export type NotificationType = Doc<"notifications">["type"];
type Urgency = NonNullable<Doc<"notifications">["urgency"]>;

export type NotificationEmail = "instant" | "digest" | "none";

export type NotificationRoute = {
  inbox: "needs_you" | "updates";
  toast: boolean;
  push: boolean;
  email: NotificationEmail;
};

export const NOTIFICATION_ROUTES: Record<NotificationType, NotificationRoute> =
  {
    mention: { inbox: "needs_you", toast: true, push: true, email: "instant" },
    routed_question: {
      inbox: "needs_you",
      toast: true,
      push: true,
      email: "instant",
    },
    thread_answer: {
      inbox: "needs_you",
      toast: true,
      push: true,
      email: "digest",
    },
    thread_reply: {
      inbox: "updates",
      toast: true,
      push: true,
      email: "digest",
    },
    task_assigned: {
      inbox: "updates",
      toast: true,
      push: true,
      email: "instant",
    },
    changes_requested: {
      inbox: "updates",
      toast: true,
      push: false,
      email: "none",
    },
    task_complete: {
      inbox: "updates",
      toast: false,
      push: false,
      email: "digest",
    },
    status_changed: {
      inbox: "updates",
      toast: false,
      push: false,
      email: "digest",
    },
    session_archived: {
      inbox: "updates",
      toast: false,
      push: false,
      email: "none",
    },
    system: { inbox: "updates", toast: true, push: false, email: "digest" },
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

export function waitsForReply(notification: { type: NotificationType }): boolean {
  return notification.type === "mention";
}

export function isNeedsYouNotification(
  notification: RoutableNotification,
): boolean {
  if (notification.chatTarget === undefined) return false;
  if (notification.type === "system") return true;
  return NOTIFICATION_ROUTES[notification.type].inbox === "needs_you";
}
