import type { AccentColor } from "../themeTokens";

export interface UserInitialsFields {
  firstName?: string | null;
  lastName?: string | null;
  fullName?: string | null;
  email?: string | null;
  accentColor?: AccentColor | null;
}

function firstLetter(text: string): string {
  return Array.from(text)[0] ?? "";
}

export function userDisplayName(user: UserInitialsFields): string {
  return (
    `${user.firstName ?? ""} ${user.lastName ?? ""}`.trim() ||
    user.fullName?.trim() ||
    ""
  );
}

export function userInitials(user: UserInitialsFields): string {
  const name = userDisplayName(user);
  const parts = name.split(/\s+/).filter(Boolean);
  const first = parts[0];
  const last = parts.length > 1 ? parts[parts.length - 1] : undefined;
  const letters = first
    ? firstLetter(first) + (last ? firstLetter(last) : "")
    : firstLetter(user.email?.trim() ?? "");
  return letters.toUpperCase() || "?";
}
