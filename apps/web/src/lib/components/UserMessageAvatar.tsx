import { CHAT_AVATAR_SIZE } from "@eva/shared/chatAvatar";
import { UserInitials } from "@eva/shared/user-initials";
import type { UserInitialsFields } from "@eva/shared";
import { Avatar, AvatarFallback } from "@vvedantb/ui";
import type { Id } from "@eva/backend";

export function UserMessageAvatar({
  userId,
  user,
  size = "sm",
  className = "size-5",
}: {
  userId?: Id<"users">;
  user?: UserInitialsFields;
  size?: "sm" | "md" | "lg" | "xl" | "chat";
  className?: string;
}) {
  if (userId) {
    return (
      <UserInitials userId={userId} user={user} hideLastSeen size={size} />
    );
  }
  return (
    <Avatar
      className={className}
      style={
        size === "chat"
          ? { width: CHAT_AVATAR_SIZE, height: CHAT_AVATAR_SIZE }
          : undefined
      }
    >
      <AvatarFallback className="bg-secondary text-3xs text-muted-foreground">
        U
      </AvatarFallback>
    </Avatar>
  );
}
