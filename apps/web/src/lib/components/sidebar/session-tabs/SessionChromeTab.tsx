import type { Id } from "@eva/backend";
import {
  cn,
  ContextMenu,
  ContextMenuContent,
  ContextMenuTrigger,
  HoverCard,
  HoverCardContent,
  HoverCardTrigger,
  LoadingState,
} from "@vvedantb/ui";
import { IconGitPullRequest, IconX } from "@vvedantb/ui/icons";
import type { PrState } from "@eva/shared";
import { prStateIconClass } from "@/lib/components/prStateIconClass";
import { DynamicLink } from "@/lib/components/DynamicLink";
import {
  SANDBOX_STATUS_STYLES,
  type SandboxStatus,
} from "@/lib/components/sandbox/sandboxStatusStyles";
import { useRenamePopover } from "@/lib/components/rename/RenamePopover";
import { SessionRenamePopover } from "@/lib/components/rename/SessionRenamePopover";
import { SessionHoverCardBody } from "@/lib/components/sidebar/SidebarListHoverCard";
import {
  SessionMenuItems,
  type SessionMenuSession,
} from "@/lib/components/sidebar/SessionMenuItems";
import type { TabGroupColor } from "@/lib/components/sidebar/session-tabs/tabGroupColors";
import type { RepoWithLogo } from "@/lib/utils/repoGrouping";

export const TAB_PREFERRED_WIDTH_REM = 14;

interface ChromeTabSession extends SessionMenuSession {
  userId: Id<"users">;
  _creationTime: number;
  updatedAt?: number;
  numId?: number;
  status: SandboxStatus;
  baseBranch?: string;
  prState?: PrState;
}

export interface SessionChromeTabProps {
  repo: RepoWithLogo;
  session: ChromeTabSession;
  href: string;
  isSelected: boolean;
  showSeparator: boolean;
  groupColor: TabGroupColor;
  onMarkDoneRequest: () => void;
  onClose: () => void;
  onForkNavigate: (pathSegment: string) => void;
}

export function SessionChromeTab({
  repo,
  session,
  href,
  isSelected,
  showSeparator,
  groupColor,
  onMarkDoneRequest,
  onClose,
  onForkNavigate,
}: SessionChromeTabProps) {
  const statusStyle = SANDBOX_STATUS_STYLES[session.status];
  const rename = useRenamePopover();

  return (
    <HoverCard openDelay={400}>
      <ContextMenu>
        <SessionRenamePopover session={session} rename={rename}>
          <ContextMenuTrigger asChild>
            <HoverCardTrigger asChild>
              <div
                className={cn(
                  "group relative flex h-9 w-full min-w-8 items-center rounded-t-[0.625rem] transition-colors @container",
                  isSelected
                    ? cn(
                        "z-10 border-2 border-b-0 bg-background text-foreground",
                        groupColor.border,
                      )
                    : "text-muted-foreground hover:bg-foreground/6 hover:text-foreground",
                )}
                onMouseDown={(e) => {
                  if (e.button === 1) e.preventDefault();
                }}
                onAuxClick={(e) => {
                  if (e.button !== 1) return;
                  e.preventDefault();
                  e.stopPropagation();
                  onClose();
                }}
              >
                {showSeparator ? (
                  <span
                    aria-hidden
                    className="absolute left-0 top-1/2 h-4 w-px -translate-y-1/2 bg-border transition-opacity group-hover:opacity-0"
                  />
                ) : null}
                {isSelected ? (
                  <>
                    <span
                      aria-hidden
                      className={cn(
                        "pointer-events-none absolute -left-2.5 bottom-0 h-2 w-2.5 bg-[radial-gradient(circle_at_top_left,transparent_7.5px,currentColor_8px,currentColor_10px,var(--background)_10.5px)]",
                        groupColor.accent,
                      )}
                    />
                    <span
                      aria-hidden
                      className={cn(
                        "pointer-events-none absolute -right-2.5 bottom-0 h-2 w-2.5 bg-[radial-gradient(circle_at_top_right,transparent_7.5px,currentColor_8px,currentColor_10px,var(--background)_10.5px)]",
                        groupColor.accent,
                      )}
                    />
                  </>
                ) : null}
                <DynamicLink
                  to={href}
                  className="motion-press flex h-full min-w-0 flex-1 items-center gap-2.5 pl-3 pr-1 text-[0.8125rem] active:scale-[0.98] [@container(max-width:4.5rem)]:justify-center [@container(max-width:4.5rem)]:px-0"
                >
                  {session.isExecuting === true ? (
                    <span className="flex shrink-0 items-center" title="Working">
                      <LoadingState
                        label="Working"
                        variant="Drive"
                        size="sm"
                        iconOnly
                      />
                    </span>
                  ) : (
                    <span
                      className={cn(
                        "size-1.5 shrink-0 rounded-full",
                        statusStyle.dot,
                      )}
                      title={statusStyle.label}
                    />
                  )}
                  <span className="min-w-0 flex-1 truncate font-medium [@container(max-width:4.5rem)]:hidden">
                    {session.title}
                  </span>
                  {session.prUrl ? (
                    <IconGitPullRequest
                      size={14}
                      className={cn(
                        "shrink-0 [@container(max-width:11rem)]:hidden",
                        prStateIconClass(session.prState),
                      )}
                    />
                  ) : null}
                </DynamicLink>
                <button
                  type="button"
                  aria-label={`Close ${session.title}`}
                  title="Close tab"
                  className={cn(
                    "max-sm:hit-target motion-press mr-2 flex size-6 shrink-0 items-center justify-center rounded-full text-muted-foreground hover:bg-foreground/10 hover:text-foreground active:scale-[0.92] focus-visible:opacity-100 [@container(max-width:7.5rem)]:hidden",
                    isSelected
                      ? "opacity-100"
                      : "reveal-on-hover",
                  )}
                  onClick={(e) => {
                    e.preventDefault();
                    e.stopPropagation();
                    onClose();
                  }}
                >
                  <IconX size={14} />
                </button>
              </div>
            </HoverCardTrigger>
          </ContextMenuTrigger>
        </SessionRenamePopover>
        <ContextMenuContent
          onClick={(e) => e.stopPropagation()}
          onCloseAutoFocus={rename.onMenuCloseAutoFocus}
        >
          <SessionMenuItems
            variant="context"
            showOpenInNewTab
            session={session}
            href={href}
            onRenameRequest={rename.request}
            onForkNavigate={onForkNavigate}
            onMarkDoneRequest={onMarkDoneRequest}
          />
        </ContextMenuContent>
      </ContextMenu>
      <HoverCardContent
        side="bottom"
        align="start"
        sideOffset={6}
        className="w-64 p-3"
      >
        <SessionHoverCardBody
          app={repo}
          title={session.title}
          sessionId={session._id}
          createdAt={session._creationTime}
          updatedAt={session.updatedAt}
          userId={session.userId}
          baseBranch={session.baseBranch}
        />
      </HoverCardContent>
    </HoverCard>
  );
}
