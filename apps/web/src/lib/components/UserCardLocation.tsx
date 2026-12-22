import type { SyntheticEvent } from "react";
import { useQuery } from "convex-helpers/react/cache/hooks";
import { api } from "@eva/backend";
import type { Id } from "@eva/backend";
import type { UserProfile } from "@eva/shared/userCardFooter";
import { userDisplayName } from "@eva/shared/userInitials";
import { presenceOf } from "@eva/shared/userPresence";
import { Button } from "@vvedantb/ui";
import { useFollow } from "@/lib/contexts/FollowContext";
import { describeLocation } from "@/lib/utils/describeLocation";

function keepFromCardTrigger(event: SyntheticEvent) {
  event.stopPropagation();
}

export function UserCardLocation({
  userId,
  user,
}: {
  userId: Id<"users">;
  user: UserProfile;
}) {
  const me = useQuery(api.auth.me);
  const { following, startFollowing, stopFollowing } = useFollow();
  const location = describeLocation(user.lastSeenPath);
  const online = presenceOf(user.lastSeenAt, Date.now()).kind === "online";

  if (!location || !online || !me || me === userId) return null;

  const isFollowing = following?.userId === userId;
  return (
    <div className="mt-3 flex items-center gap-2 rounded-control bg-surface-secondary/60 py-1 pl-2.5 pr-1 text-xs">
      <span className="min-w-0 flex-1 truncate" title={location}>
        {location}
      </span>
      <Button
        size="xs"
        variant="secondary"
        className="shrink-0"
        onPointerDown={keepFromCardTrigger}
        onClick={(event) => {
          keepFromCardTrigger(event);
          if (isFollowing) stopFollowing();
          else startFollowing(userId, userDisplayName(user) || user.email || "Unknown");
        }}
      >
        {isFollowing ? "Stop following" : "Follow"}
      </Button>
    </div>
  );
}
