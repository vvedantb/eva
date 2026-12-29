import { useRef } from "react";
import { Link } from "@tanstack/react-router";
import {
  cn,
  ContextMenu,
  ContextMenuContent,
  ContextMenuItem,
  ContextMenuTrigger,
  RelativeDateTime,
} from "@vvedantb/ui";
import { m } from "motion/react";
import { IconGitPullRequest, IconPencil } from "@vvedantb/ui/icons";
import { useRenamePopover } from "@/lib/components/rename/RenamePopover";
import { PrRenamePopover } from "@/lib/components/sidebar/_components/PrRenamePopover";
import { SidebarAppIcon } from "@/lib/components/sidebar/_components/SidebarAppIcon";
import { type RepoWithLogo } from "@/lib/utils/repoGrouping";
import {
  SharedLayoutNavSurface,
  sidebarNavLinkClass,
} from "@/lib/components/sidebar/SharedLayoutNav";
import {
  SESSIONS_TEXT_INDENT,
} from "@/lib/components/sidebar/_utils/sessionsSidebarLayout";
import {
  useOpenPrOnGithubClick,
  useOpenPrsOnGithub,
} from "@/lib/hooks/useOpenPrsOnGithub";
import { sidebarRowPresence } from "@/lib/components/sidebar/_utils/sidebarRowPresence";

const HOVER_INTENT_MS = 90;

interface ReviewsSidebarRowProps {
  pr: {
    number: number;
    title: string;
    state: "open" | "closed";
    draft: boolean;
    authorLogin: string | null;
    updatedAt: string;
  };
  app: RepoWithLogo;
  href: string;
  githubUrl: string;
  isActive: boolean;
  onNavigate?: () => void;
  onPrefetch: () => void;
}

export function ReviewsSidebarRow({
  pr,
  app,
  href,
  githubUrl,
  isActive,
  onNavigate,
  onPrefetch,
}: ReviewsSidebarRowProps) {
  const rename = useRenamePopover();
  const openPrOnGithubClick = useOpenPrOnGithubClick();
  const prefetch = useOpenPrsOnGithub() ? undefined : onPrefetch;
  const intentTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const cancelIntent = () => {
    if (intentTimer.current === null) return;
    clearTimeout(intentTimer.current);
    intentTimer.current = null;
  };

  return (
    <m.div {...sidebarRowPresence}>
      <ContextMenu>
        <PrRenamePopover rename={rename} repoId={app._id} pr={pr}>
          <ContextMenuTrigger asChild>
            <SharedLayoutNavSurface
              itemId={`${app._id}-${pr.number}`}
              isActive={isActive}
            >
              <Link
                to={href}
                search={(prev) => prev}
                preload="intent"
                onPointerDown={(event) => {
                  if (event.button !== 0) return;
                  cancelIntent();
                  prefetch?.();
                }}
                onClick={(event) => {
                  openPrOnGithubClick(event, githubUrl);
                  onNavigate?.();
                }}
                onPointerEnter={() => {
                  cancelIntent();
                  if (prefetch === undefined) return;
                  intentTimer.current = setTimeout(prefetch, HOVER_INTENT_MS);
                }}
                onPointerLeave={cancelIntent}
                onFocus={prefetch}
                className={cn(
                  sidebarNavLinkClass(isActive),
                  "flex-col items-start gap-0.5 py-2.5",
                )}
              >
                <span className="flex w-full min-w-0 items-center gap-2">
                  <SidebarAppIcon repo={app} />
                  <span className="truncate text-sm font-medium">{pr.title}</span>
                </span>
                <span
                  className={cn(
                    "flex w-full min-w-0 items-center gap-1.5 text-2xs text-muted-foreground",
                    SESSIONS_TEXT_INDENT,
                  )}
                >
                  <span className="flex shrink-0 items-center gap-0.5">
                    <IconGitPullRequest
                      size={12}
                      className={
                        pr.draft || pr.state !== "open"
                          ? "text-muted-foreground"
                          : "text-success"
                      }
                    />
                    #{pr.number}
                  </span>
                  {pr.authorLogin ? (
                    <span className="truncate">{pr.authorLogin}</span>
                  ) : null}
                  <span className="ml-auto shrink-0">
                    <RelativeDateTime at={new Date(pr.updatedAt).getTime()} />
                  </span>
                </span>
              </Link>
            </SharedLayoutNavSurface>
          </ContextMenuTrigger>
        </PrRenamePopover>
        <ContextMenuContent onCloseAutoFocus={rename.onMenuCloseAutoFocus}>
          <ContextMenuItem onSelect={rename.request}>
            <IconPencil size={16} />
            Rename
          </ContextMenuItem>
        </ContextMenuContent>
      </ContextMenu>
    </m.div>
  );
}
