import type { Id } from "@eva/backend";
import { UserInitials } from "@eva/shared/user-initials";
import { IconAt } from "@tabler/icons-react";

/** Who mentioned you. The @ stands in when the person is not known. */
export function MentionAvatar({ userId }: { userId: Id<"users"> | undefined }) {
  return (
    <span className="flex size-7 shrink-0 items-center justify-center rounded-full bg-surface-secondary">
      {userId ? (
        <UserInitials userId={userId} size="md" hideLastSeen disableProfileCard />
      ) : (
        <IconAt size={16} className="text-muted-foreground" />
      )}
    </span>
  );
}
