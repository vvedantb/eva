import { useSimpleViewPart } from "@eva/shared/experimentalFlags";
import { AppTag } from "@/lib/components/AppLogo";
import type { RepoWithLogo } from "@/lib/utils/repoGrouping";
import {
  cn,
  Badge,
  Checkbox,
  LIST_ROW_CONTROL_CLASS,
  ListRow,
  LoadingState,
  Tooltip,
  TooltipContent,
  TooltipTrigger,
  UnreadDot,
} from "@vvedantb/ui";
import { MarqueeOnHover } from "@/lib/components/MarqueeOnHover";
import type { api, Id } from "@eva/backend";
import type { FunctionReturnType } from "convex/server";
import { UserInitials } from "@eva/shared/user-initials";
import {
  SANDBOX_STATUS_STYLES,
  showsSandboxStatusDot,
  type SandboxStatus,
} from "@/lib/components/sandbox/sandboxStatusStyles";
import {
  IconClock,
  IconDots,
  IconGitPullRequest,
  IconTag,
} from "@tabler/icons-react";
import {
  statusConfig,
  type DisplayStatus,
} from "@/lib/components/tasks/TaskStatusBadge";
import { prStateIconClass } from "@/lib/components/prStateIconClass";
import { prStateLabel, type PrState } from "@eva/shared";
import { PriorityIcon } from "@/lib/components/priority/PriorityIcon";
import { AwaitingAnswerMark } from "@/lib/components/ui/AwaitingAnswerMark";
import {
  PRIORITY_LABELS,
  type Priority,
} from "@/lib/components/priority/priorityMeta";
import dayjs, { compactRelativeTime } from "@eva/shared/dates";
import { useState, type MouseEvent, type ReactElement, type ReactNode } from "react";
import { DynamicLink } from "@/lib/components/DynamicLink";
import { toInternalRepoHref } from "@/lib/utils/repoUrl";
import { EntityNumLabel } from "@/lib/components/ui/EntityNumLabel";
import { CARD_KEBAB_CLASS } from "@/lib/components/ui/cardKebab";
import { MachineLine } from "@/lib/components/computers/MachineLine";
import { SidebarListHoverCard } from "@/lib/components/sidebar/SidebarListHoverCard";

type User = FunctionReturnType<typeof api.users.listAll>[number];

interface QuickTaskCardProps {
  app?: RepoWithLogo;
  id: Id<"sessions">;
  title: string;
  description?: string;
  status: DisplayStatus;
  prState?: PrState;
  priority?: Priority;
  numId?: number;
  scheduledAt?: number;
  tags?: string[];
  createdByUser?: User;
  createdAt: number;
  hasError?: boolean;
  sandboxStatus?: SandboxStatus;
  href?: string;
  onClick?: (event: MouseEvent<HTMLElement>) => void;
  isSelecting?: boolean;
  isSelected?: boolean;
  isActive?: boolean;
  onToggleSelect?: (event: { shiftKey: boolean }) => void;
  onOpenMenu?: (button: HTMLElement) => void;
  isAgentActive?: boolean;
  hasUnread?: boolean;
  isAwaitingAnswer?: boolean;
  awaitingHint?: string;
  layout?: "card" | "row";
}

export function QuickTaskCard({
  app,
  id,
  title,
  description,
  status,
  prState,
  priority,
  numId,
  scheduledAt,
  tags,
  createdByUser,
  createdAt,
  hasError = false,
  sandboxStatus,
  href,
  onClick,
  isSelecting,
  isSelected,
  isActive,
  onToggleSelect,
  onOpenMenu,
  isAgentActive = false,
  hasUnread = false,
  isAwaitingAnswer = false,
  awaitingHint = "Eva asked you a question",
  layout = "card",
}: QuickTaskCardProps) {
  const isRow = layout === "row";
  const showError = hasError && status !== "done";
  const statusMeta = statusConfig[status];
  const accentClass = showError ? "bg-destructive" : statusMeta.bar;
  const isInProgress = !hasError && status === "in_progress";
  const showAgentPulse = !hasError && !isInProgress && isAgentActive;
  const simpleSandboxControls = useSimpleViewPart("sandboxControls");
  const [armed, setArmed] = useState(false);

  const settledPr = prState === "merged" || prState === "closed" ? prState : undefined;
  const hasMetadata = settledPr !== undefined || (tags !== undefined && tags.length > 0);

  const creatorFirstName =
    createdByUser?.firstName ?? createdByUser?.fullName?.split(/\s+/)[0];

  const age = (
    <span className="shrink-0 text-2xs tabular-nums text-muted-foreground/70">
      {compactRelativeTime(createdAt)}
    </span>
  );

  const menu = onOpenMenu ? (
    <button
      type="button"
      className={cn(CARD_KEBAB_CLASS, LIST_ROW_CONTROL_CLASS)}
      onClick={(e) => {
        e.stopPropagation();
        e.preventDefault();
        onOpenMenu(e.currentTarget);
      }}
      aria-label="Task actions"
      aria-haspopup="menu"
    >
      <IconDots className="size-3.5" />
    </button>
  ) : null;

  const tagBadges = tags?.map((tag) => (
    <Badge
      key={tag}
      variant="secondary"
      className="max-w-28 px-1.5 py-0 text-3xs font-medium leading-4"
    >
      <span className="flex min-w-0 items-center gap-0.5">
        <IconTag className="size-2.5 shrink-0" />
        <span className="truncate">{tag}</span>
      </span>
    </Badge>
  ));

  const checkbox = isSelecting ? (
    <Checkbox
      checked={isSelected}
      onClick={(event) => {
        event.stopPropagation();
        event.preventDefault();
        onToggleSelect?.({ shiftKey: event.shiftKey });
      }}
      className={cn("shrink-0", !isRow && "mt-0.5", LIST_ROW_CONTROL_CLASS)}
    />
  ) : null;

  const titleLine = (
    <div className="flex min-w-0 flex-1 items-baseline gap-1.5">
      {app && isRow ? (
        <span className="shrink-0 self-center">
          <AppTag repo={app} />
        </span>
      ) : null}
      <EntityNumLabel numId={numId} />
      <MarqueeOnHover className="min-w-0 flex-1 text-2sm font-medium leading-5 text-foreground transition-colors duration-[var(--motion-base)] group-hover:text-primary">
        {title}
      </MarqueeOnHover>
    </div>
  );
  const titleBlock =
    app && !isRow ? (
      <div className="flex min-w-0 flex-1 flex-col gap-1">
        <AppTag repo={app} />
        {titleLine}
      </div>
    ) : (
      titleLine
    );

  const scheduledHint = scheduledAt
    ? `${status === "todo" ? "Scheduled" : "Was scheduled"} for ${dayjs(scheduledAt).format("MMM D, h:mm A")}`
    : null;
  const marks = (
    <>
      {priority ? (
        <CardHint armed={armed} hint={PRIORITY_LABELS[priority]}>
          <span className="relative flex items-center hit-target">
            <PriorityIcon level={priority} size={14} />
          </span>
        </CardHint>
      ) : null}
      {isAwaitingAnswer ? (
        <CardHint armed={armed} hint={awaitingHint}>
          <span className="relative flex items-center hit-target">
            <AwaitingAnswerMark />
          </span>
        </CardHint>
      ) : showAgentPulse ? (
        <CardHint armed={armed} hint="Eva is replying">
          <span className="relative flex items-center hit-target">
            <LoadingState label="Working" variant="Drive" size="sm" iconOnly />
          </span>
        </CardHint>
      ) : sandboxStatus && showsSandboxStatusDot(sandboxStatus, simpleSandboxControls) ? (
        <CardHint armed={armed} hint={SANDBOX_STATUS_STYLES[sandboxStatus].label}>
          <span
            className={cn(
              "relative size-2 shrink-0 rounded-full hit-target",
              SANDBOX_STATUS_STYLES[sandboxStatus].dot,
            )}
          />
        </CardHint>
      ) : null}
      <UnreadDot show={hasUnread && !isAgentActive} />
      {scheduledHint ? (
        <CardHint armed={armed} hint={scheduledHint}>
          <span className="relative flex items-center text-primary hit-target">
            <IconClock className="size-3.5" />
          </span>
        </CardHint>
      ) : null}
    </>
  );

  const rowBody = (
    <div className="flex min-w-0 items-center gap-2">
      {checkbox}
      {titleBlock}
      {age}
      <div className="flex shrink-0 items-center gap-1.5">
        {marks}
        {menu}
      </div>
    </div>
  );

  const cardBody = (
    <>
      <div className="flex min-w-0 items-start gap-2">
        {checkbox}
        {titleBlock}
        <div className="flex shrink-0 items-center gap-1.5 pt-0.5">
          {marks}
        </div>
      </div>

      {hasMetadata ? (
        <div className="flex min-w-0 flex-wrap items-center gap-1">
          {settledPr ? (
            <Badge
              variant="secondary"
              className="px-1.5 py-0 text-3xs font-medium leading-4"
            >
              <span className="flex items-center gap-0.5">
                <IconGitPullRequest
                  className={cn("size-2.5 shrink-0", prStateIconClass(settledPr))}
                />
                {prStateLabel(settledPr)}
              </span>
            </Badge>
          ) : null}
          {tagBadges}
        </div>
      ) : null}

      <div className="mt-0.5 flex items-center justify-between gap-2 pt-0.5">
        <div className="flex min-w-0 items-center gap-1.5">
          {createdByUser ? (
            <>
              <UserInitials user={createdByUser} size="sm" />
              {creatorFirstName ? (
                <MarqueeOnHover className="min-w-0 text-2xs text-muted-foreground/75">
                  <span data-pii>{creatorFirstName}</span>
                </MarqueeOnHover>
              ) : null}
            </>
          ) : null}
        </div>
        <div className="flex shrink-0 items-center gap-1.5">
          {age}
          {menu}
        </div>
      </div>
    </>
  );

  const card = (
    <ListRow
      accentClassName={accentClass}
      selected={isActive}
      link={
        href ? (
          <DynamicLink to={toInternalRepoHref(href)} search={true} />
        ) : undefined
      }
      onClick={onClick}
      aria-label={title}
      data-task-id={id}
      onPointerEnter={(event) => {
        if (event.pointerType === "mouse") setArmed(true);
      }}
      contentClassName={
        isRow
          ? "px-2.5 py-1.5 pl-3 sm:pl-3.5"
          : "flex flex-col gap-1.5 px-2.5 py-2 pl-3 sm:px-3 sm:py-2.5 sm:pl-3.5"
      }
      className={cn(
        showError
          ? "border border-destructive/30 bg-destructive/5"
          : isInProgress
            ? "bg-card"
            : undefined,
        isSelected && "ring-2 ring-primary/40",
      )}
    >
      {isRow ? rowBody : cardBody}
    </ListRow>
  );

  const wrappedCard = isRow ? (
    <SidebarListHoverCard
      title={title}
      preview={description}
      createdAt={createdAt}
      userId={createdByUser?._id}
      details={
        <div className="flex flex-col gap-2">
          {tagBadges && tagBadges.length > 0 ? (
            <div className="flex flex-wrap gap-1">{tagBadges}</div>
          ) : null}
          <MachineLine id={id} />
        </div>
      }
    >
      {card}
    </SidebarListHoverCard>
  ) : (
    card
  );

  return wrappedCard;
}

function CardHint({
  armed,
  hint,
  children,
}: {
  armed: boolean;
  hint: ReactNode;
  children: ReactElement;
}) {
  if (!armed) return children;
  return (
    <Tooltip>
      <TooltipTrigger asChild>{children}</TooltipTrigger>
      <TooltipContent>{hint}</TooltipContent>
    </Tooltip>
  );
}
