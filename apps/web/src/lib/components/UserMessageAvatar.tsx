import { InitialsAvatar, UserInitials } from "@eva/shared/user-initials";
import type { UserInitialsFields } from "@eva/shared";
import type { Id } from "@eva/backend";

export function UserMessageAvatar({
  userId,
  user,
  size = "sm",
}: {
  userId?: Id<"users">;
  user?: UserInitialsFields;
  size?: "sm" | "md" | "lg" | "xl" | "chat";
}) {
  if (userId) {
    return (
      <UserInitials userId={userId} user={user} hideLastSeen size={size} />
    );
  }
  return <InitialsAvatar user={undefined} size={size} />;
}
