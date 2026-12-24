import type { ReactNode } from "react";
import { useNavigate } from "@tanstack/react-router";
import { usePaginatedQuery } from "convex-helpers/react/cache/hooks";
import { api, type Id } from "@eva/backend";
import { compactRelativeTime } from "@eva/shared/dates";
import { isInternalAppHref } from "@eva/shared/safeUrl";
import { UserInitials } from "@eva/shared/user-initials";
import { IconAt } from "@tabler/icons-react";
import {
  Button,
  CenteredSpinner,
  EmptyState,
  HoverCard,
  HoverCardContent,
  HoverCardTrigger,
  Spinner,
} from "@vvedantb/ui";
import { hrefToNavigateOptions } from "@/lib/utils/repoUrl";

const PAGE_SIZE = 20;
const LOAD_AHEAD_PX = 120;

function LoadMoreOnView({ onView }: { onView: () => void }) {
  return (
    <li
      aria-hidden
      className="h-px shrink-0"
      ref={(node) => {
        if (!node) return;
        const observer = new IntersectionObserver(
          (entries) => {
            if (entries.some((entry) => entry.isIntersecting)) onView();
          },
          { root: node.parentElement, rootMargin: `${LOAD_AHEAD_PX}px` },
        );
        observer.observe(node);
        return () => observer.disconnect();
      }}
    />
  );
}

function MentionAvatar({ userId }: { userId: Id<"users"> | undefined }) {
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

function MentionsList({ onNavigate }: { onNavigate: () => void }) {
  const navigate = useNavigate();
  const {
    results: mentions,
    status,
    loadMore,
  } = usePaginatedQuery(
    api.notifications.listMentions,
    {},
    { initialNumItems: PAGE_SIZE },
  );

  if (status === "LoadingFirstPage") {
    return <CenteredSpinner label="Loading mentions" className="min-h-40" />;
  }
  if (mentions.length === 0) {
    return (
      <EmptyState.Root enter={false} className="min-h-40 py-4">
        <EmptyState.Icon icon={IconAt} size={24} />
        <EmptyState.Title className="text-xs">No mentions yet</EmptyState.Title>
      </EmptyState.Root>
    );
  }
  return (
    <ul className="scrollbar scroll-fade flex max-h-80 flex-col gap-0.5 overflow-y-auto overscroll-contain">
      {mentions.map((mention) => {
        const href = mention.href;
        return (
          <li key={mention._id}>
            <Button
              variant="ghost"
              disabled={href === undefined || !isInternalAppHref(href)}
              onClick={() => {
                if (href === undefined || !isInternalAppHref(href)) return;
                onNavigate();
                navigate(hrefToNavigateOptions(href));
              }}
              className="flex h-auto w-full min-w-0 items-start justify-start gap-2 rounded-control px-2 py-1.5 text-left font-normal whitespace-normal hover:bg-segment disabled:cursor-default"
            >
              <MentionAvatar userId={mention.askedBy} />
              <span className="flex min-w-0 flex-1 flex-col gap-0.5">
                <span className="flex min-w-0 items-baseline justify-between gap-2">
                  <span data-pii className="truncate text-xs font-medium text-foreground">
                    {mention.title}
                  </span>
                  <span className="shrink-0 text-3xs text-muted-foreground">
                    {compactRelativeTime(mention.createdAt)}
                  </span>
                </span>
                {mention.message ?? mention.contextLabel ? (
                  <span data-pii className="line-clamp-2 text-xs text-muted-foreground">
                    {mention.message ?? mention.contextLabel}
                  </span>
                ) : null}
              </span>
            </Button>
          </li>
        );
      })}
      {status === "CanLoadMore" ? (
        <LoadMoreOnView onView={() => loadMore(PAGE_SIZE)} />
      ) : null}
      {status === "LoadingMore" ? (
        <li className="flex justify-center py-2">
          <Spinner size="sm" aria-label="Loading more mentions" />
        </li>
      ) : null}
    </ul>
  );
}

export function RailMentionsHoverCard({
  onNavigate,
  children,
}: {
  onNavigate: () => void;
  children: ReactNode;
}) {
  return (
    <HoverCard openDelay={150}>
      <HoverCardTrigger asChild>{children}</HoverCardTrigger>
      <HoverCardContent side="right" align="start" sideOffset={8} className="w-72 p-2">
        <p className="px-2 pb-1 text-xs font-medium text-foreground">Mentions</p>
        <MentionsList onNavigate={onNavigate} />
      </HoverCardContent>
    </HoverCard>
  );
}
