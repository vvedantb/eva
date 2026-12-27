import { useSimpleViewPart } from "@eva/shared/experimentalFlags";
import { AppTag } from "@/lib/components/AppLogo";
import type { RepoWithLogo } from "@/lib/utils/repoGrouping";
import type { Id } from "@eva/backend";
import type { MouseEvent, SyntheticEvent } from "react";
import { UserInitials } from "@eva/shared/user-initials";
import { compactRelativeTime } from "@eva/shared/dates";
import { IconDots, IconFolderFilled } from "@tabler/icons-react";
import {
  cn,
  AvatarStack,
  ContextMenu,
  ContextMenuTrigger,
  ContextMenuContent,
  Checkbox,
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuTrigger,
  LIST_ROW_CONTROL_CLASS,
  ListRow,
  Tooltip,
  TooltipContent,
  TooltipTrigger,
  UnreadDot,
} from "@vvedantb/ui";
import { MarqueeOnHover } from "@/lib/components/MarqueeOnHover";
import { DynamicLink } from "@/lib/components/DynamicLink";
import { toInternalRepoHref } from "@/lib/utils/repoUrl";
import {
  projectListNeedsYouLabel,
  projectPeopleIds,
  projectSessionCountLabel,
  type ProjectListStatus,
} from "@eva/shared/projectView";
import { ProjectProgressBar } from "./ProjectProgressBar";
import { ProjectCardMenuItems } from "./_components/ProjectCardMenuItems";
import { useProjectMenu } from "./_components/useProjectMenu";
import {
  SANDBOX_STATUS_STYLES,
  showsSandboxStatusDot,
  type SandboxStatus,
} from "@/lib/components/sandbox/sandboxStatusStyles";
import { AwaitingAnswerMark } from "@/lib/components/ui/AwaitingAnswerMark";
import { NeedsYouMark } from "@/lib/components/ui/NeedsYouMark";
import { EntityNumLabel } from "@/lib/components/ui/EntityNumLabel";
import { CARD_KEBAB_CLASS } from "@/lib/components/ui/cardKebab";

const stopPropagation = (event: SyntheticEvent) => event.stopPropagation();

const KEEP_FROM_DRAG = {
  onKeyDown: stopPropagation,
  onMouseDown: stopPropagation,
  onTouchStart: stopPropagation,
};

interface ProjectCardProps {
  projectId: Id<"projects">;
  userId: Id<"users">;
  title: string;
  description?: string;
  rawInput?: string;
  branchName?: string;
  numId?: number;
  createdAt: number;
  headerColor: string;
  members?: Array<Id<"users">>;
  projectLead?: Id<"users">;
  personName?: string;
  status?: ProjectListStatus;
  sandboxStatus?: SandboxStatus;
  hasUnread?: boolean;
  isAwaitingAnswer?: boolean;
  awaitingHint?: string;
  isActive?: boolean;
  isSelecting?: boolean;
  isSelected?: boolean;
  onToggleSelect?: (event: { shiftKey: boolean }) => void;
  href?: string;
  onClick?: (event: MouseEvent<HTMLElement>) => void;
  archived?: boolean;
  completed?: boolean;
  onArchive: () => void;
  repoId: Id<"githubRepos">;
  app?: RepoWithLogo;
}

export function ProjectCard({
  app,
  projectId,
  userId,
  title,
  description,
  rawInput,
  branchName,
  numId,
  createdAt,
  headerColor,
  members,
  projectLead,
  personName,
  status,
  sandboxStatus,
  hasUnread = false,
  isAwaitingAnswer = false,
  awaitingHint = "Eva asked you a question",
  isActive,
  isSelecting,
  isSelected,
  onToggleSelect,
  href,
  onClick,
  archived,
  completed,
  onArchive,
  repoId,
}: ProjectCardProps) {
  const simpleSandboxControls = useSimpleViewPart("sandboxControls");
  const { menuProps, dialogs, isEditOpen } = useProjectMenu({
    repoId,
    projectId,
    title,
    description,
    creatorId: userId,
    projectLead,
    href,
    showOpenInNewTab: true,
    branchName,
    archived,
    completed,
    onArchive,
  });
  const previewText = description ?? rawInput;
  const needsYouLabel = status ? projectListNeedsYouLabel(status) : undefined;
  const sessionCountLabel = projectSessionCountLabel(status);

  const MAX_AVATARS = 3;
  const allAvatarIds = projectPeopleIds({ userId, projectLead, members });
  const shownAvatarIds = allAvatarIds.slice(0, MAX_AVATARS);
  const hiddenCount = allAvatarIds.length - MAX_AVATARS;

  const cardContent = (
    <ListRow
      className={cn("shrink-0", isSelected && "ring-2 ring-primary/40")}
      decoration={
        <div
          className={cn(
            // design-check-ignore-next-line — stage colours are light; white text is unreadable on them
            "flex items-center gap-1.5 px-3 py-1.5 text-2xs font-medium text-black",
            headerColor,
          )}
        >
          <IconFolderFilled size={13} className="shrink-0" />
          Project
          {sessionCountLabel ? (
            <span className="ml-auto font-medium tabular-nums">
              {sessionCountLabel}
            </span>
          ) : null}
        </div>
      }
      selected={isActive}
      link={
        href ? (
          <DynamicLink to={toInternalRepoHref(href)} search={true} />
        ) : undefined
      }
      onClick={
        isEditOpen || isSelecting || onClick
          ? (event) => {
              if (isEditOpen) {
                event.preventDefault();
                return;
              }
              if (isSelecting) {
                event.preventDefault();
                onToggleSelect?.({ shiftKey: event.shiftKey });
                return;
              }
              onClick?.(event);
            }
          : undefined
      }
      aria-label={title}
      contentClassName="flex flex-col gap-1.5 px-3 py-2.5"
    >
      <div className="flex min-w-0 items-start gap-2">
        {isSelecting ? (
          <Checkbox
            checked={isSelected}
            onClick={(event) => {
              event.stopPropagation();
              event.preventDefault();
              onToggleSelect?.({ shiftKey: event.shiftKey });
            }}
            className={cn("mt-0.5 shrink-0", LIST_ROW_CONTROL_CLASS)}
          />
        ) : null}
        <div className="min-w-0 flex-1">
          {app ? (
            <div className="mb-1">
              <AppTag repo={app} />
            </div>
          ) : null}
          <div className="flex min-w-0 items-baseline gap-1.5">
            <EntityNumLabel numId={numId} />
            <MarqueeOnHover className="min-w-0 flex-1 text-2sm font-medium leading-5 text-foreground transition-colors duration-[var(--motion-base)] group-hover:text-primary">
              {title}
            </MarqueeOnHover>
          </div>
          {previewText ? (
            <p
              className={cn(
                "mt-1 line-clamp-2 text-xs leading-relaxed text-pretty",
                description
                  ? "text-muted-foreground"
                  : "italic text-muted-foreground/80",
              )}
            >
              {previewText}
            </p>
          ) : null}
        </div>
        {isAwaitingAnswer ? (
          <Tooltip>
            <TooltipTrigger asChild>
              <span className="relative mt-[3px] flex items-center hit-target">
                <AwaitingAnswerMark />
              </span>
            </TooltipTrigger>
            <TooltipContent>{awaitingHint}</TooltipContent>
          </Tooltip>
        ) : needsYouLabel !== undefined ? (
          <Tooltip>
            <TooltipTrigger asChild>
              <span className="relative mt-[3px] flex items-center hit-target">
                <NeedsYouMark />
              </span>
            </TooltipTrigger>
            <TooltipContent>{needsYouLabel}</TooltipContent>
          </Tooltip>
        ) : sandboxStatus &&
          showsSandboxStatusDot(sandboxStatus, simpleSandboxControls) ? (
          <Tooltip>
            <TooltipTrigger asChild>
              <span
                className={cn(
                  "relative mt-1.5 size-2 shrink-0 rounded-full hit-target",
                  SANDBOX_STATUS_STYLES[sandboxStatus].dot,
                )}
              />
            </TooltipTrigger>
            <TooltipContent>
              {SANDBOX_STATUS_STYLES[sandboxStatus].label}
            </TooltipContent>
          </Tooltip>
        ) : null}
        <UnreadDot show={hasUnread} className="mt-[7px]" />
      </div>

      <ProjectProgressBar
        status={status}
        className={cn("h-1", LIST_ROW_CONTROL_CLASS)}
      />

      <div className="mt-0.5 pt-0.5">
        <div className="flex items-center justify-between gap-2">
          <div className="flex min-w-0 items-center gap-1.5">
            <AvatarStack size={18} className="-space-x-0.5">
              {shownAvatarIds.map((id) => (
                <UserInitials key={id} userId={id} hideLastSeen />
              ))}
            </AvatarStack>
            {hiddenCount > 0 ? (
              <span className="text-2xs font-medium tabular-nums text-muted-foreground">
                +{hiddenCount}
              </span>
            ) : null}
            {personName ? (
              <MarqueeOnHover className="min-w-0 text-2xs text-muted-foreground/75">
                <span data-pii>{personName}</span>
              </MarqueeOnHover>
            ) : null}
          </div>
          <div className="flex shrink-0 items-center gap-1.5">
            <span className="shrink-0 text-2xs tabular-nums text-muted-foreground/70">
              {compactRelativeTime(createdAt)}
            </span>
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <button
                type="button"
                aria-label="Project actions"
                onClick={(e) => e.stopPropagation()}
                className={cn(
                  CARD_KEBAB_CLASS,
                  LIST_ROW_CONTROL_CLASS,
                )}
              >
                <IconDots className="size-3.5" />
              </button>
            </DropdownMenuTrigger>
            <DropdownMenuContent
              align="end"
              {...KEEP_FROM_DRAG}
              onClick={(e) => e.stopPropagation()}
            >
              <ProjectCardMenuItems variant="dropdown" {...menuProps} />
            </DropdownMenuContent>
          </DropdownMenu>
          </div>
        </div>
      </div>

      <div className="contents" {...KEEP_FROM_DRAG}>
        {dialogs}
      </div>
    </ListRow>
  );

  return (
    <ContextMenu>
      <ContextMenuTrigger asChild>{cardContent}</ContextMenuTrigger>
      <ContextMenuContent {...KEEP_FROM_DRAG} onClick={(e) => e.stopPropagation()}>
        <ProjectCardMenuItems variant="context" {...menuProps} />
      </ContextMenuContent>
    </ContextMenu>
  );
}
