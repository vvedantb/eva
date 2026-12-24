import { useEffect, useRef } from "react";
import { cn, Badge, RelativeDateTime } from "@vvedantb/ui";
import type { InboxRow } from "@eva/shared/inbox";
import { RepoLogo } from "@/lib/components/RepoLogo";
import { MentionAvatar } from "@/lib/components/notifications/MentionAvatar";
import {
  NotificationIcon,
  NotificationStatusIcon,
} from "@/lib/components/notifications/notification-config";
import { repoDisplayLabel, type RepoWithLogo } from "@/lib/utils/repoGrouping";

export function InboxRowItem({
  row,
  repo,
  selected,
  onSelect,
}: {
  row: InboxRow;
  repo: RepoWithLogo | undefined;
  selected: boolean;
  onSelect: () => void;
}) {
  const rowRef = useRef<HTMLButtonElement>(null);
  /* eslint-disable no-effect/no-event-handler */
  useEffect(() => {
    if (selected) rowRef.current?.scrollIntoView({ block: "nearest" });
  }, [selected]);
  /* eslint-enable no-effect/no-event-handler */

  return (
    // design-check-ignore-next-line — a full-width two-line row; Button would force control height and padding
    <button
      ref={rowRef}
      onClick={onSelect}
      aria-current={selected ? "true" : undefined}
      className={cn(
        "motion-press flex w-full min-w-0 items-center gap-3 px-4 py-3 text-left transition-colors active:scale-[0.99] focus-visible:outline-hidden",
        selected ? "bg-surface-secondary" : "hover:bg-surface-secondary/40",
      )}
    >
      <span className="flex w-1.5 shrink-0 justify-center" aria-hidden>
        {row.unread ? <span className="size-1.5 rounded-full bg-primary" /> : null}
      </span>
      {row.action === "reply" ? (
        <MentionAvatar userId={row.askedBy} />
      ) : (
        <InboxSourceAvatar repo={repo} notice={row.notice} />
      )}
      <span className="flex min-w-0 flex-1 flex-col">
        <span className="flex min-w-0 items-center gap-1.5">
          <span
            className={cn(
              "truncate text-sm",
              row.unread ? "font-medium text-foreground" : "font-normal text-muted-foreground",
            )}
          >
            {row.title}
          </span>
          {row.action === "answer" ? (
            <Badge variant="warning" className="h-4 shrink-0 px-1.5 text-3xs">
              Question
            </Badge>
          ) : null}
          {row.action === "review" ? (
            <Badge variant="secondary" className="h-4 shrink-0 px-1.5 text-3xs">
              PR
            </Badge>
          ) : null}
        </span>
        {row.detail ? (
          <span className="truncate text-xs leading-relaxed text-muted-foreground">
            {row.detail}
          </span>
        ) : null}
      </span>
      <RelativeDateTime
        at={row.at}
        className="shrink-0 text-xs tabular-nums text-muted-foreground"
      />
      {row.notice ? <NotificationStatusIcon notification={row.notice} /> : null}
    </button>
  );
}

function InboxSourceAvatar({
  repo,
  notice,
}: {
  repo: RepoWithLogo | undefined;
  notice: InboxRow["notice"];
}) {
  if (!repo) {
    return notice ? (
      <NotificationIcon notification={notice} size="sm" />
    ) : (
      <span className="size-7 shrink-0 rounded-full bg-surface-secondary" aria-hidden />
    );
  }
  return (
    <span className="size-7 shrink-0">
      <RepoLogo
        logoUrl={repo.logoUrl}
        size={28}
        fallback={
          <span className="flex size-7 shrink-0 items-center justify-center rounded-full bg-surface-secondary text-xs font-medium text-muted-foreground">
            {repoDisplayLabel(repo).charAt(0).toUpperCase()}
          </span>
        }
      />
    </span>
  );
}
