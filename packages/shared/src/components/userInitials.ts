/** No accent here: the preview overlay bundles this file, and accent types pull in the whole backend. */
export interface UserNameFields {
  firstName?: string | null;
  lastName?: string | null;
  fullName?: string | null;
  email?: string | null;
}

function firstLetter(text: string): string {
  return Array.from(text)[0] ?? "";
}

export function userDisplayName(user: UserNameFields): string {
  return (
    `${user.firstName ?? ""} ${user.lastName ?? ""}`.trim() ||
    user.fullName?.trim() ||
    ""
  );
}

export function userInitials(user: UserNameFields): string {
  const name = userDisplayName(user);
  const parts = name.split(/\s+/).filter(Boolean);
  const first = parts[0];
  const last = parts.length > 1 ? parts[parts.length - 1] : undefined;
  const letters = first
    ? firstLetter(first) + (last ? firstLetter(last) : "")
    : firstLetter(user.email?.trim() ?? "");
  return letters.toUpperCase() || "?";
}
