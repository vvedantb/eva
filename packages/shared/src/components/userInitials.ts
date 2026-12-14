export interface UserInitialsFields {
  firstName?: string | null;
  lastName?: string | null;
  fullName?: string | null;
  email?: string | null;
}

function firstLetter(text: string): string {
  return Array.from(text)[0] ?? "";
}

/**
 * The letters an initials avatar shows: the first letter of the first and last
 * name parts, upper case ("Vedant B." gives "VB"). One letter for a single
 * name. With no name, the first letter of the email; with neither, "?".
 */
export function userInitials(user: UserInitialsFields): string {
  const name =
    `${user.firstName ?? ""} ${user.lastName ?? ""}`.trim() ||
    user.fullName ||
    "";
  const parts = name.split(/\s+/).filter(Boolean);
  const first = parts[0];
  const last = parts.length > 1 ? parts[parts.length - 1] : undefined;
  const letters = first
    ? firstLetter(first) + (last ? firstLetter(last) : "")
    : firstLetter(user.email?.trim() ?? "");
  return letters.toUpperCase() || "?";
}
