import { UnreadCornerBadge, UnreadDot } from "@vvedantb/ui";
import { useQuery } from "convex-helpers/react/cache/hooks";
import { api } from "@eva/backend";
import { useAveUnread } from "@/lib/components/ave/aveUnread";

export function AveBadge() {
  const waitingCount = useQuery(api.routedThreads.countWaitingForMe, {});
  const hasUnread = useAveUnread();
  return (
    <>
      <UnreadCornerBadge count={waitingCount} />
      <UnreadDot
        show={hasUnread && !((waitingCount ?? 0) > 0)}
        className="ave-unread-dot absolute -bottom-0.5 -right-0.5 size-3"
      />
    </>
  );
}
