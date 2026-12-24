import { useQuery } from "convex-helpers/react/cache/hooks";
import { api, type Id } from "@eva/backend";
import { threadLatestAnswerText } from "@eva/shared";
import { compactRelativeTime } from "@eva/shared/dates";
import { UserInitials } from "@eva/shared/user-initials";

export function ThreadSummary({
  rootId,
  replyCount,
  replierIds,
  lastReplyAt,
  showAnswer = false,
  onOpen,
}: {
  rootId: string;
  replyCount: number;
  replierIds: readonly Id<"users">[];
  lastReplyAt?: number;
  /** Adds Eva's newest answer in one line, for a preview comment in the chat. */
  showAnswer?: boolean;
  onOpen: () => void;
}) {
  const unread = useQuery(api.threads.readState, { rootId })?.unread ?? 0;
  const answer = useQuery(api.threads.latestAnswer, showAnswer ? { rootId } : "skip");
  return (
    // design-check-ignore-next-line — avatars and a count in one pill; Button would force control height
    <button
      type="button"
      onClick={onOpen}
      className="flex max-w-full shrink-0 items-center gap-1.5 whitespace-nowrap rounded-control px-1 py-0.5 text-xs hover:bg-accent-soft"
    >
      {replierIds.length > 0 ? (
        <span className="flex -space-x-1">
          {replierIds.map((userId) => (
            <UserInitials key={userId} userId={userId} hideLastSeen size="sm" />
          ))}
        </span>
      ) : null}
      <span className="font-medium text-primary">
        {replyCount === 1 ? "1 reply" : `${replyCount} replies`}
      </span>
      {lastReplyAt !== undefined ? (
        <span className="text-muted-foreground tabular-nums">
          {compactRelativeTime(lastReplyAt)}
        </span>
      ) : null}
      {unread > 0 ? (
        <span className="rounded-full bg-mention px-1.5 text-2xs font-medium text-mention-foreground tabular-nums">
          {unread} new
        </span>
      ) : null}
      {answer ? (
        <span className="min-w-0 max-w-md truncate text-muted-foreground">
          {threadLatestAnswerText(answer)}
        </span>
      ) : null}
    </button>
  );
}
