import { UserAvatar } from "@vvedantb/ui";
import { UserInitials } from "@eva/shared/user-initials";
import { CHAT_AVATAR_SIZE } from "@eva/shared/chatAvatar";
import type { UserInitialsFields } from "@eva/shared";
import type { Id } from "@eva/backend";

export function UserMessageAvatar({
  userId,
  user,
  size,
}: {
  userId?: Id<"users">;
  user?: UserInitialsFields;
  size: "md" | "chat";
}) {
  if (userId) {
    return (
      <UserInitials userId={userId} user={user} hideLastSeen size={size} />
    );
  }
  return <UserAvatar user={null} size={size === "md" ? 28 : CHAT_AVATAR_SIZE} />;
}
