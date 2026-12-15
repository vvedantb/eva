import { UserInitials } from "@eva/shared/user-initials";
import type { UserInitialsFields } from "@eva/shared";
import { Avatar, AvatarFallback } from "@vvedantb/ui";
import type { Id } from "@eva/backend";

export function UserMessageAvatar({
  userId,
  user,
  size = "sm",
  className = "h-4 w-4",
}: {
  userId?: Id<"users">;
  user?: UserInitialsFields;
  size?: "sm" | "md" | "lg" | "xl";
  className?: string;
}) {
  if (userId) {
    return (
      <UserInitials userId={userId} user={user} hideLastSeen size={size} />
    );
  }
  return (
    <Avatar className={className}>
      <AvatarFallback className="bg-secondary text-3xs text-muted-foreground">
        U
      </AvatarFallback>
    </Avatar>
  );
}
