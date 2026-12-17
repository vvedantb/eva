import type { TaskStatus } from "./taskMeta";

type UserNameFields = {
  fullName?: string | null;
  firstName?: string | null;
  lastName?: string | null;
  email?: string | null;
};

const TASK_TEXT_EDITABLE_STATUSES: TaskStatus[] = ["draft", "todo", "business_review"];

export function canEditTaskText(status: TaskStatus | undefined, hasActiveRun: boolean): boolean {
  if (hasActiveRun) return false;
  return TASK_TEXT_EDITABLE_STATUSES.some((s) => s === status);
}

/** Why the title or description is read-only right now. */
export function taskTextLockReason(hasActiveRun: boolean, field: "Title" | "Description"): string {
  return hasActiveRun
    ? `${field} can't be edited while the agent is running`
    : `${field} can only be edited in To Do or Business Review`;
}

export function getUserDisplayName(user: UserNameFields): string {
  if (user.fullName?.trim()) return user.fullName.trim();
  const parts = [user.firstName, user.lastName].filter(
    (p): p is string => typeof p === "string" && p.length > 0,
  );
  if (parts.length > 0) return parts.join(" ");
  if (user.email?.trim()) return user.email.trim();
  return "Unnamed User";
}

/**
 * The subscribe bell's view of a task: whether the current user follows it,
 * the current user's own row ("You"), and every other user, in list order.
 */
export function taskSubscriptionView<User extends { _id: string }>(
  subscriberIds: Iterable<string>,
  currentUserId: string | null | undefined,
  users: readonly User[] | undefined,
): { ids: Set<string>; isSubscribed: boolean; you: User | undefined; others: User[] } {
  const ids = new Set(subscriberIds);
  const all = users ?? [];
  return {
    ids,
    isSubscribed: currentUserId ? ids.has(currentUserId) : false,
    you: all.find((user) => user._id === currentUserId),
    others: all.filter((user) => user._id !== currentUserId),
  };
}
