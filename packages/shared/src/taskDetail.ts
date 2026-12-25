import type { TaskStatus } from "./taskMeta";

type UserNameFields = {
  fullName?: string | null;
  firstName?: string | null;
  lastName?: string | null;
  email?: string | null;
};

export function canEditTaskText(status: TaskStatus | undefined, hasActiveRun: boolean): boolean {
  return status !== undefined && !hasActiveRun;
}

export function taskTextLockReason(field: "Title" | "Description"): string {
  return `${field} can't be edited while the agent is running`;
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
