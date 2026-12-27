import { useSimpleViewPart } from "@eva/shared/experimentalFlags";
import { DynamicLink } from "@/lib/components/DynamicLink";
import type { Id } from "@eva/backend";
import {
  cn,
  HoverCard,
  HoverCardContent,
  HoverCardTrigger,
  LoadingState,
  UnreadDot,
} from "@vvedantb/ui";
import { MarqueeOnHover } from "@/lib/components/MarqueeOnHover";
import {
  IconGitFork,
  IconGitPullRequest,
  IconPencil,
} from "@tabler/icons-react";
import { prStateLabel, type PrState } from "@eva/shared";
import { prStateIconClass } from "@/lib/components/prStateIconClass";
import {
  SANDBOX_STATUS_STYLES,
  sandboxDisplayStatus,
  showsSandboxStatusDot,
  type SandboxStatus,
} from "@/lib/components/sandbox/sandboxStatusStyles";
import {
  SessionFolderAuthor,
  SessionHoverCardBody,
} from "@/lib/components/sidebar/SidebarListHoverCard";
import { AwaitingAnswerMark } from "@/lib/components/ui/AwaitingAnswerMark";
import { useSessionsSidebarSettings } from "@/lib/components/sidebar/useSessionsSidebarSettings";
import type { RepoPathParts } from "@/lib/components/sidebar/_utils/repoSessionPaths";
import { repoDisplayLabel, type RepoWithLogo } from "@/lib/utils/repoGrouping";
import { AppLogo } from "@/lib/components/AppLogo";
import {
  SidebarRowTime,
  SidebarScheduledTime,
} from "@/lib/components/sidebar/_components/SidebarRowTime";
import {
  SESSIONS_LEADING_SLOT,
  SESSIONS_ROW_X,
  SESSIONS_TEXT_INDENT,
} from "@/lib/components/sidebar/_utils/sessionsSidebarLayout";

type SessionLinkedFrom = RepoPathParts;

interface SidebarSessionItemProps {
  href: string;
  title: string;
  isRegeneratingTitle?: boolean;
  sessionId: Id<"sessions">;
  userId: Id<"users">;
  createdAt: number;
  updatedAt?: number;
  status: SandboxStatus;
  sandboxError?: string;
  isExecuting?: boolean;
  isAwaitingAnswer?: boolean;
  hasUnread?: boolean;
  hasDraft?: boolean;
  isSelected: boolean;
  onNavigate?: () => void;
  prUrl?: string;
  prState?: PrState;
  baseBranch?: string;
  linkedRepoCount?: number;
  linkedFrom?: SessionLinkedFrom;
  forkedFromSessionId?: Id<"sessions">;
  repo: RepoWithLogo;
  showApp?: boolean;
  scheduledAt?: number;
}

function ForkedGlyph({ show }: { show: boolean }) {
  if (!show) return null;
  return (
    <IconGitFork
      size={12}
      className="shrink-0 text-muted-foreground"
      title="Forked session"
    />
  );
}

function LinkedRepoCountBadge({ count }: { count?: number }) {
  if (!count) return null;
  return (
    <span
      className="shrink-0 rounded-full bg-sidebar-accent px-1.5 py-px text-3xs font-medium tabular-nums text-muted-foreground"
      title={`${count} linked ${count === 1 ? "repository" : "repositories"}`}
    >
      +{count}
    </span>
  );
}

function LinkedFromHint({ linkedFrom }: { linkedFrom?: SessionLinkedFrom }) {
  if (!linkedFrom) return null;
  return (
    <span className="shrink-0 truncate text-3xs text-muted-foreground/70">
      via {repoDisplayLabel(linkedFrom)}
    </span>
  );
}

function SessionPrIcon({
  prUrl,
  prState,
}: {
  prUrl?: string;
  prState?: PrState;
}) {
  const hideGitDetails = useSimpleViewPart("gitDetails");
  if (hideGitDetails || !prUrl) return null;
  return (
    <IconGitPullRequest
      size={12}
      className={cn("shrink-0", prStateIconClass(prState))}
      title={`PR: ${prStateLabel(prState)}`}
    />
  );
}

export function SessionStatusLeading({
  label,
  dotClassName,
  isExecuting,
  isAwaitingAnswer,
}: {
  label: string;
  dotClassName: string;
  isExecuting: boolean;
  isAwaitingAnswer: boolean;
}) {
  if (isAwaitingAnswer) {
    return (
      <span className={SESSIONS_LEADING_SLOT} title="Waiting for your answer">
        <AwaitingAnswerMark />
      </span>
    );
  }
  if (isExecuting) {
    return (
      <span className={SESSIONS_LEADING_SLOT} title="Working">
        <LoadingState label="Working" variant="Drive" size="sm" iconOnly />
      </span>
    );
  }
  return (
    <span className={SESSIONS_LEADING_SLOT} title={label}>
      <span className={cn("size-2 shrink-0 rounded-full", dotClassName)} />
    </span>
  );
}

export function TitleRegeneratingHint({
  show,
  className,
}: {
  show: boolean;
  className?: string;
}) {
  if (!show) return null;
  return (
    <span className={cn("shrink-0 text-2xs text-muted-foreground", className)}>
      Regenerating…
    </span>
  );
}

export function SidebarSessionItem({
  href,
  title,
  isRegeneratingTitle = false,
  sessionId,
  userId,
  createdAt,
  updatedAt,
  status,
  sandboxError,
  isExecuting = false,
  isAwaitingAnswer = false,
  hasUnread = false,
  hasDraft = false,
  isSelected,
  onNavigate,
  prUrl,
  prState,
  baseBranch,
  linkedRepoCount,
  linkedFrom,
  forkedFromSessionId,
  repo,
  showApp = false,
  scheduledAt,
}: SidebarSessionItemProps) {
  const app = showApp ? repo : undefined;
  const isFork = forkedFromSessionId !== undefined;
  const simpleSandboxControls = useSimpleViewPart("sandboxControls");
  const { settings } = useSessionsSidebarSettings();
  const isFolder = settings.layout === "folder";
  const displayStatus = sandboxDisplayStatus({ status, sandboxError });
  const statusStyle = SANDBOX_STATUS_STYLES[displayStatus];
  const statusLabel =
    displayStatus === "error" && sandboxError
      ? `${statusStyle.label} — ${sandboxError}`
      : statusStyle.label;
  const activityAt = updatedAt ?? createdAt;

  const titleClass = cn(
    "min-w-0 flex-1 transition-colors duration-[var(--motion-base)]",
    isSelected
      ? "font-medium text-sidebar-primary"
      : "text-sidebar-foreground/80 hover:text-sidebar-foreground",
  );

  const showLeading =
    app !== undefined ||
    isAwaitingAnswer ||
    isExecuting ||
    showsSandboxStatusDot(displayStatus, simpleSandboxControls);
  const showUnread = hasUnread && !isExecuting;
  const trailingMark =
    hasDraft && !showUnread ? (
      <IconPencil
        size={12}
        className="shrink-0 text-muted-foreground"
        title="Unsent message"
        aria-label="Unsent message"
      />
    ) : (
      <UnreadDot show={showUnread} />
    );
  const statusLeading =
    app !== undefined && !isAwaitingAnswer && !isExecuting ? (
      <span className={SESSIONS_LEADING_SLOT} title={repoDisplayLabel(app)}>
        <AppLogo repo={app} size={18} />
      </span>
    ) : showLeading ? (
    <SessionStatusLeading
      label={statusLabel}
      dotClassName={statusStyle.dot}
      isExecuting={isExecuting}
      isAwaitingAnswer={isAwaitingAnswer}
    />
  ) : null;

  const link = (
    <DynamicLink
      to={href}
      onClick={onNavigate}
      className={cn(
        "block rounded-menu-item py-1.5 text-2sm leading-[18px] focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-sidebar-ring/40",
        SESSIONS_ROW_X,
      )}
    >
      {isFolder ? (
        <div className="flex min-w-0 flex-col gap-1">
          <div className="flex min-w-0 items-center gap-2">
            {statusLeading}
            <MarqueeOnHover className={titleClass}>{title}</MarqueeOnHover>
            <TitleRegeneratingHint show={isRegeneratingTitle} />
            <ForkedGlyph show={isFork} />
            <LinkedRepoCountBadge count={linkedRepoCount} />
            {trailingMark}
          </div>
          <div
            className={cn(
              "flex min-w-0 items-center gap-2 opacity-60",
              showLeading && SESSIONS_TEXT_INDENT,
            )}
          >
            <div className="min-w-0 flex-1">
              {linkedFrom ? (
                <LinkedFromHint linkedFrom={linkedFrom} />
              ) : (
                <SessionFolderAuthor userId={userId} />
              )}
            </div>
            <div className="flex shrink-0 items-center gap-1.5">
              <SessionPrIcon prUrl={prUrl} prState={prState} />
              {scheduledAt === undefined ? (
                <SidebarRowTime at={activityAt} />
              ) : (
                <SidebarScheduledTime at={scheduledAt} />
              )}
            </div>
          </div>
        </div>
      ) : (
        <div className="flex min-w-0 items-center gap-2">
          {statusLeading}
          <MarqueeOnHover className={titleClass}>{title}</MarqueeOnHover>
          <TitleRegeneratingHint show={isRegeneratingTitle} />
          <ForkedGlyph show={isFork} />
          <LinkedRepoCountBadge count={linkedRepoCount} />
          <LinkedFromHint linkedFrom={linkedFrom} />
          <SessionPrIcon prUrl={prUrl} prState={prState} />
          {scheduledAt === undefined ? null : (
            <SidebarScheduledTime at={scheduledAt} />
          )}
          {trailingMark}
        </div>
      )}
    </DynamicLink>
  );

  if (isFolder) return link;

  return (
    <HoverCard>
      <HoverCardTrigger asChild>{link}</HoverCardTrigger>
      <HoverCardContent
        side="right"
        align="start"
        sideOffset={8}
        className="w-64 p-3"
      >
        <SessionHoverCardBody
          app={repo}
          title={title}
          sessionId={sessionId}
          createdAt={createdAt}
          updatedAt={updatedAt}
          userId={userId}
          baseBranch={baseBranch}
        />
      </HoverCardContent>
    </HoverCard>
  );
}
